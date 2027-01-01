/**
 * Server-only Vending Trader reads over machine_listings. Every query goes
 * through liveResale(): approved (status = 'active'), resale by the
 * classification rule, with a usable location. Filtering, sorting, counting
 * and paging happen in the database.
 */
import { revalidateTag, unstable_cache } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { onlyResale } from "../classification";
import { TRADER_CATEGORIES, categoryForType, inCategory, type TraderCategoryId } from "../categories";
import type { TraderFilters } from "../filters";
import { CARD_COLUMNS, DETAIL_COLUMNS, toCard, toDetail, type TraderCard, type TraderDetail } from "../listing";

export const PAGE_SIZE = 12;
/** Cached public figures (never listings a visitor's session unlocked). */
export const TRADER_CACHE_TAG = "vending-trader";
const REVALIDATE_SECONDS = 300;
const RELATED = 3;
const UNKNOWN_PLACE = '("","Unknown","unknown")';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** PostgREST: the requested page starts past the last row. */
const OUT_OF_RANGE = "PGRST103";

type Row = Record<string, unknown>;

interface Result<T> {
  data: T | null;
  count: number | null;
  error: { code?: string; message: string } | null;
}

/** The select builder methods used here. Narrowed by hand: the generated type is too deep to compose. */
interface Query extends PromiseLike<Result<Row[]>> {
  eq(column: string, value: string | boolean): this;
  neq(column: string, value: string): this;
  is(column: string, value: null): this;
  in(column: string, values: readonly string[]): this;
  not(column: string, operator: string, value: string | null): this;
  or(filters: string): this;
  ilike(column: string, pattern: string): this;
  gte(column: string, value: number): this;
  lte(column: string, value: number): this;
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): this;
  range(from: number, to: number): this;
  limit(count: number): this;
  maybeSingle(): PromiseLike<Result<Row>>;
}

function liveResale(columns: string, head = false): Query {
  const q = supabaseAdmin.from("machine_listings").select(columns, { count: "exact", head }) as unknown as Query;
  return onlyResale(q.eq("status", "active"))
    .not("city", "is", null).not("state", "is", null)
    .not("city", "in", UNKNOWN_PLACE).not("state", "in", UNKNOWN_PLACE);
}

const SEARCHED = ["title", "machine_make", "machine_model", "machine_type", "description", "city"];
const MAX_TERMS = 6;

/** Every word must appear somewhere in the listing. q is already sanitized. */
function matching(query: Query, q: string): Query {
  const terms = q.split(" ").filter(Boolean).slice(0, MAX_TERMS);
  return terms.reduce((acc, t) => acc.or(SEARCHED.map((c) => `${c}.ilike.%${t}%`).join(",")), query);
}

/** An exact, case-insensitive match: wildcards in the value are escaped. */
const literal = (v: string) => v.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "_");

function within(query: Query, f: TraderFilters): Query {
  let q = query;
  if (f.min !== null) q = q.gte("asking_price", f.min);
  if (f.max !== null) q = q.lte("asking_price", f.max);
  return q;
}

function filtered(f: TraderFilters): Query {
  let q = within(matching(liveResale(CARD_COLUMNS), f.q), f);
  if (f.category) q = inCategory(q, f.category);
  if (f.make) q = q.ilike("machine_make", literal(f.make));
  if (f.condition) q = q.eq("condition", f.condition);
  if (f.state) q = q.eq("state", f.state);
  if (f.delivery) q = q.eq("includes_delivery", true);
  return f.reader ? q.eq("includes_card_reader", true) : q;
}

/** Listings without a price sort last either way; id keeps paging stable. */
function sorted(query: Query, f: TraderFilters): Query {
  const q = f.sort === "newest"
    ? query.order("created_at", { ascending: false })
    : query.order("asking_price", { ascending: f.sort === "price-low", nullsFirst: false });
  return q.order("id", { ascending: true });
}

export interface SearchResult {
  items: TraderCard[];
  total: number;
  page: number;
  pages: number;
}

interface PageRows {
  rows: Row[];
  total: number;
}

/** One page of rows, or null when the page lies past the end. */
async function readPage(f: TraderFilters): Promise<PageRows | null> {
  const from = (f.page - 1) * PAGE_SIZE;
  const { data, count, error } = await sorted(filtered(f), f).range(from, from + PAGE_SIZE - 1);
  if (error?.code === OUT_OF_RANGE) return null;
  if (error) throw new Error(`vending trader search failed: ${error.message}`);
  const rows = data ?? [];
  return rows.length === 0 && from > 0 ? null : { rows, total: count ?? 0 };
}

/** A page past the end (an old link, a sold machine) shows the first page. */
export async function searchTrader(f: TraderFilters): Promise<SearchResult> {
  const asked = await readPage(f);
  const found = asked ?? (await readPage({ ...f, page: 1 })) ?? { rows: [], total: 0 };
  return {
    items: found.rows.map(toCard),
    total: found.total,
    page: asked ? f.page : 1,
    pages: Math.max(1, Math.ceil(found.total / PAGE_SIZE)),
  };
}

/** One live resale listing, or null (unknown, new equipment, pending, sold…). */
export async function getTraderListing(id: string): Promise<TraderDetail | null> {
  if (!UUID.test(id)) return null;
  const { data, error } = await liveResale(DETAIL_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`vending trader listing failed: ${error.message}`);
  return data ? toDetail(data) : null;
}

async function relatedBy(listing: TraderDetail, narrow: (q: Query) => Query): Promise<TraderCard[]> {
  const { data } = await narrow(liveResale(CARD_COLUMNS).neq("id", listing.id))
    .order("created_at", { ascending: false }).order("id", { ascending: true }).limit(RELATED);
  return (data ?? []).map(toCard);
}

/** Same category first, then the same manufacturer, newest first. */
export async function relatedListings(listing: TraderDetail): Promise<TraderCard[]> {
  const category = categoryForType(listing.machineType).id;
  const make = listing.make;
  const [byCategory, byMake] = await Promise.all([
    relatedBy(listing, (q) => inCategory(q, category)),
    make ? relatedBy(listing, (q) => q.ilike("machine_make", literal(make))) : [],
  ]);
  const seen = new Set<string>();
  return [...byCategory, ...byMake].filter((c) => !seen.has(c.id) && seen.add(c.id)).slice(0, RELATED);
}

export type CategoryCounts = Partial<Record<TraderCategoryId, number>>;

async function countCategory(id: TraderCategoryId): Promise<number> {
  const { count, error } = await inCategory(liveResale("id", true), id);
  if (error) throw new Error("vending trader count failed");
  return count ?? 0;
}

const cachedCounts = unstable_cache(
  async (): Promise<CategoryCounts> =>
    Object.fromEntries(await Promise.all(TRADER_CATEGORIES.map(async (c) => [c.id, await countCategory(c.id)] as const))),
  ["vending-trader-counts-v1"],
  { revalidate: REVALIDATE_SECONDS, tags: [TRADER_CACHE_TAG] },
);

/** Live listings per category. Empty when they can't be read (counts are then left out). */
export async function categoryCounts(): Promise<CategoryCounts> {
  try {
    return await cachedCounts();
  } catch {
    return {};
  }
}

const MAKES_SCAN = 1000;

const cachedMakes = unstable_cache(
  async (): Promise<string[]> => {
    const { data, error } = await liveResale("machine_make").not("machine_make", "is", null).order("machine_make").limit(MAKES_SCAN);
    if (error) throw new Error("vending trader makes failed");
    const byKey = new Map<string, string>();
    for (const r of data ?? []) {
      const make = String(r.machine_make).trim();
      if (make && !byKey.has(make.toLowerCase())) byKey.set(make.toLowerCase(), make);
    }
    return [...byKey.values()];
  },
  ["vending-trader-makes-v1"],
  { revalidate: REVALIDATE_SECONDS, tags: [TRADER_CACHE_TAG] },
);

/** Manufacturers with a live resale listing, for the filter. */
export async function traderMakes(): Promise<string[]> {
  try {
    return await cachedMakes();
  } catch {
    return [];
  }
}

/** After an administrator changes a listing, cached counts and previews are re-read. */
export function refreshTraderCache(): void {
  try {
    revalidateTag(TRADER_CACHE_TAG, { expire: 0 });
  } catch {
    // Outside a request (tests, scripts): the cache expires on its own.
  }
}

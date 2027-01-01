/**
 * Vending Trader search state <-> URL. Everything read from the URL is
 * untrusted: unknown values are dropped, so the same parser also makes a
 * safe "back to results" link out of a ?from= value. Pure module.
 */
import { sanitizeSearch } from "@/lib/sanitizeSearch";
import { US_STATE_NAMES, US_STATES } from "@/lib/types";
import { isPreOwned, type PreOwnedCondition } from "./classification";
import { traderCategory, type TraderCategoryId } from "./categories";
import { CONDITION_COPY } from "./conditions";

export const SORTS = {
  newest: "Newest listings",
  "price-low": "Price: low to high",
  "price-high": "Price: high to low",
} as const;
export type TraderSort = keyof typeof SORTS;

export interface TraderFilters {
  q: string;
  category: TraderCategoryId | null;
  make: string;
  condition: PreOwnedCondition | null;
  min: number | null;
  max: number | null;
  state: string | null;
  delivery: boolean;
  reader: boolean;
  sort: TraderSort;
  page: number;
}

export const NO_FILTERS: TraderFilters = {
  q: "", category: null, make: "", condition: null, min: null, max: null, state: null, delivery: false, reader: false, sort: "newest", page: 1,
};

export const BROWSE_PATH = "/vending-trader/browse";
const MAX_PRICE = 10_000_000;
const MAX_PAGE = 10_000;

type Params = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

function price(v: string): number | null {
  const n = Number(v.replace(/[$,\s]/g, ""));
  return v.trim() && Number.isFinite(n) && n >= 0 && n <= MAX_PRICE ? Math.round(n) : null;
}

function pageNumber(v: string): number {
  const n = Number.parseInt(v, 10);
  return n >= 1 && n <= MAX_PAGE ? n : 1;
}

/** "US" is how nationwide listings are stored. */
export function stateName(code: string): string {
  return code === "US" ? "Nationwide" : (US_STATE_NAMES[code] ?? code);
}

function knownState(v: string): string | null {
  const code = v.trim().toUpperCase();
  return code === "US" || (US_STATES as readonly string[]).includes(code) ? code : null;
}

function prices(p: Params): Pick<TraderFilters, "min" | "max"> {
  const min = price(first(p.min));
  const max = price(first(p.max));
  // A reversed range is a slip, not a search for nothing.
  return min !== null && max !== null && min > max ? { min: max, max: min } : { min, max };
}

export function parseFilters(p: Params): TraderFilters {
  const condition = first(p.condition);
  const sort = first(p.sort);
  return {
    q: sanitizeSearch(first(p.q)).replace(/\s+/g, " ").slice(0, 80),
    category: traderCategory(first(p.category))?.id ?? null,
    make: first(p.make).replace(/\s+/g, " ").trim().slice(0, 100),
    condition: isPreOwned(condition) ? condition : null,
    ...prices(p),
    state: knownState(first(p.state)),
    delivery: first(p.delivery) === "1",
    reader: first(p.reader) === "1",
    sort: Object.hasOwn(SORTS, sort) ? (sort as TraderSort) : "newest",
    page: pageNumber(first(p.page)),
  };
}

const flag = (on: boolean) => (on ? "1" : "");

/** Query string with only the filters that are set (stable order, no defaults). */
export function filtersQuery(f: TraderFilters): string {
  const values: Record<keyof TraderFilters, string | number | null> = {
    ...f,
    delivery: flag(f.delivery),
    reader: flag(f.reader),
    sort: f.sort === NO_FILTERS.sort ? "" : f.sort,
    page: f.page === 1 ? "" : f.page,
  };
  const out = new URLSearchParams();
  for (const key of Object.keys(NO_FILTERS) as Array<keyof TraderFilters>) {
    const value = values[key];
    if (value !== null && value !== "") out.set(key, String(value));
  }
  return out.toString();
}

export function browseHref(f: TraderFilters): string {
  const q = filtersQuery(f);
  return q ? `${BROWSE_PATH}?${q}` : BROWSE_PATH;
}

/** A new search starts on page 1. */
export function withFilters(f: TraderFilters, change: Partial<TraderFilters>): TraderFilters {
  return { ...f, page: 1, ...change };
}

export interface FilterChip {
  key: string;
  label: string;
  /** Results without this filter. */
  href: string;
}

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

type Described = Exclude<keyof TraderFilters, "sort" | "page">;

/** How a set filter reads on its chip. */
const CHIP_LABELS: { [K in Described]: (value: NonNullable<TraderFilters[K]>) => string } = {
  q: (v) => `“${v}”`,
  category: (v) => traderCategory(v)?.title ?? v,
  make: (v) => v,
  condition: (v) => CONDITION_COPY[v].label,
  min: (v) => `From ${usd(v)}`,
  max: (v) => `Up to ${usd(v)}`,
  state: stateName,
  delivery: () => "Seller offers delivery",
  reader: () => "Card reader included",
};

function chip<K extends Described>(f: TraderFilters, key: K): FilterChip[] {
  const value = f[key];
  if (value === NO_FILTERS[key] || value === null) return [];
  return [{ key, label: CHIP_LABELS[key](value as NonNullable<TraderFilters[K]>), href: browseHref(withFilters(f, { [key]: NO_FILTERS[key] })) }];
}

/** Each active filter, with the link that removes it. */
export function filterChips(f: TraderFilters): FilterChip[] {
  return (Object.keys(CHIP_LABELS) as Described[]).flatMap((key) => chip(f, key));
}

/** The results page a detail page was opened from (?from=), rebuilt from known filters only. */
export function backToResults(from: string | string[] | undefined): string {
  return browseHref(parseFilters(Object.fromEntries(new URLSearchParams(first(from)))));
}

/** Detail link that remembers the results page. */
export function listingHref(id: string, f?: TraderFilters): string {
  const from = f ? filtersQuery(f) : "";
  return `/vending-trader/${id}${from ? `?from=${encodeURIComponent(from)}` : ""}`;
}

import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSmartCoolerMachines } from "@/lib/smartCoolerMachines";
import {
  PREVIEW_COLUMNS,
  emptyPreviews,
  mapPreviews,
  toLocationPreview,
  toLocatorOpportunityPreview,
  toMachinePreview,
  toRoutePreview,
  toSmartCoolerPreview,
  toUsedMachinePreview,
  type MarketplacePreviews,
  type PreviewGroup,
} from "./previewShapes";

import { exceptResale, onlyResale } from "@/lib/vendingTrader/classification";
import { TRADER_CACHE_TAG } from "@/lib/vendingTrader/cacheTag";

/**
 * Server loader for the public marketplace previews (homepage and /explore).
 *
 * Reads the existing marketplace tables with the same visibility rules as
 * their public browse endpoints (active / public / open, not yet purchased)
 * and selects only PREVIEW_COLUMNS. Results are cached for a few minutes so
 * the homepage stays fast; a failed read is never cached.
 */

const FETCH = 12;
export const PREVIEW_LIMIT = 6;
const REVALIDATE_SECONDS = 300;
/** Same exclusions as the public browse endpoints (missing or unknown city/state). */
const UNKNOWN_PLACE = '("","Unknown","unknown")';

type Result = { data: Record<string, unknown>[] | null; count: number | null; error: unknown };

/** Widened to string so supabase-js doesn't parse the column list type. */
const cols = (k: keyof typeof PREVIEW_COLUMNS): string => PREVIEW_COLUMNS[k];

class PreviewLoadError extends Error {
  constructor(readonly previews: MarketplacePreviews) {
    super("marketplace preview read failed");
  }
}

function group<T>(res: Result, fn: (r: Record<string, unknown>) => T | null): PreviewGroup<T> {
  return { count: res.count ?? 0, items: mapPreviews(res.data, fn, PREVIEW_LIMIT) };
}

/** Lead ids already bought (the public browse list hides them too). */
async function purchasedLeadIds(): Promise<string[]> {
  const { data, error } = await supabaseAdmin.from("lead_purchases").select("request_id").eq("status", "completed");
  if (error) throw error;
  return (data ?? []).map((r) => String(r.request_id));
}

async function locations(): Promise<Result> {
  const purchased = await purchasedLeadIds();
  let q = supabaseAdmin
    .from("vending_requests")
    .select(cols("location"), { count: "exact" })
    .eq("is_public", true)
    .eq("status", "open")
    .not("city", "is", null).not("state", "is", null)
    .not("city", "in", UNKNOWN_PLACE).not("state", "in", UNKNOWN_PLACE);
  if (purchased.length) q = q.not("id", "in", `(${purchased.join(",")})`);
  return (await q.order("created_at", { ascending: false }).limit(FETCH)) as unknown as Result;
}

/**
 * S4-02A: each listing is in exactly one group. Pre-owned resale machines
 * are Vending Trader's; everything else stays with new equipment.
 */
async function machines(group: "resale" | "other"): Promise<Result> {
  const listed = supabaseAdmin.from("machine_listings").select(cols("machine"), { count: "exact" }).eq("status", "active");
  const scoped = group === "resale" ? onlyResale(listed) : exceptResale(listed);
  return (await scoped
    .not("city", "is", null).not("state", "is", null)
    .not("city", "in", UNKNOWN_PLACE).not("state", "in", UNKNOWN_PLACE)
    .order("created_at", { ascending: false })
    .limit(FETCH)) as unknown as Result;
}

async function routes(): Promise<Result> {
  return (await supabaseAdmin
    .from("route_listings")
    .select(cols("route"), { count: "exact" })
    .eq("status", "active")
    .not("city", "is", null).not("state", "is", null)
    .not("city", "in", UNKNOWN_PLACE).not("state", "in", UNKNOWN_PLACE)
    .order("created_at", { ascending: false })
    .limit(FETCH)) as unknown as Result;
}

async function locatorOpportunities(): Promise<Result> {
  return (await supabaseAdmin
    .from("placement_contracts")
    .select(cols("locator"), { count: "exact" })
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(FETCH)) as unknown as Result;
}

const EMPTY: Result = { data: [], count: 0, error: null };

async function settle(p: Promise<Result>): Promise<Result> {
  try {
    return await p;
  } catch (error) {
    return { ...EMPTY, error };
  }
}

async function loadPreviews(): Promise<MarketplacePreviews> {
  const [loc, mach, used, rte, loct, coolers] = await Promise.all([
    settle(locations()),
    settle(machines("other")),
    settle(machines("resale")),
    settle(routes()),
    settle(locatorOpportunities()),
    getSmartCoolerMachines(),
  ]);
  const previews: MarketplacePreviews = {
    locations: group(loc, toLocationPreview),
    machines: group(mach, toMachinePreview),
    usedMachines: group(used, toUsedMachinePreview),
    routes: group(rte, toRoutePreview),
    locatorOpportunities: group(loct, toLocatorOpportunityPreview),
    smartCoolers: { count: coolers.length, items: coolers.slice(0, PREVIEW_LIMIT).map(toSmartCoolerPreview) },
  };
  if ([loc, mach, used, rte, loct].some((r) => r.error)) throw new PreviewLoadError(previews);
  return previews;
}

const cachedPreviews = unstable_cache(loadPreviews, ["marketplace-previews-v2"], { revalidate: REVALIDATE_SECONDS, tags: [TRADER_CACHE_TAG] });

/** Public previews of the live marketplaces. Never throws. */
export async function getMarketplacePreviews(): Promise<MarketplacePreviews> {
  try {
    return await cachedPreviews();
  } catch (e) {
    return e instanceof PreviewLoadError ? e.previews : emptyPreviews();
  }
}

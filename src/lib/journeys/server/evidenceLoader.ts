/**
 * Server-only: collect a customer's journey evidence from their own
 * records. Every query is scoped to the subject's id (or verified email)
 * and selects explicit status/id columns only. Queries run in parallel
 * (no N+1); a family that fails is reported as unavailable so no step is
 * judged from missing data.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { LocatorState } from "@/lib/locatorApproval";
import { emptyEvidence } from "../evidence";
import {
  latestTimestamp, mapCoffee, mapFinancing, mapListings, mapLocator, mapProfile, mapPurchases, mapSupplier, mapVendingRequests, mapWebsite, mapWorkflows, type Row,
} from "../evidenceMappers";
import type { CustomerEvidence, SourceKey } from "../types";

export interface EvidenceSubject {
  userId: string;
  email: string | null;
  locatorState: LocatorState | null;
}

interface Fetched {
  rows: Row[];
  ok: boolean;
}

async function fetchRows(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<Fetched> {
  try {
    const { data, error } = await q;
    return error ? { rows: [], ok: false } : { rows: Array.isArray(data) ? (data as Row[]) : [], ok: true };
  } catch {
    return { rows: [], ok: false };
  }
}

const NONE: Promise<Fetched> = Promise.resolve({ rows: [], ok: true });

/** Escape LIKE wildcards so an email matches literally (case-insensitively). */
const likeLiteral = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

function queries(s: EvidenceSubject) {
  const db = supabaseAdmin;
  const id = s.userId;
  return {
    profile: fetchRows(db.from("profiles").select("phone, address, city, state, zip, company_name, coffee_agreement_signed, coffee_access_enabled").eq("id", id).limit(1)),
    financing: fetchRows(db.from("financing_applications").select("status, machine_listing_id, completed_pdf_uploaded_at, created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(1)),
    coolers: fetchRows(db.from("smart_cooler_purchases").select("status, created_at").eq("user_id", id).limit(100)),
    machinesBought: s.email ? fetchRows(db.from("machine_listing_purchases").select("status, created_at").ilike("email", likeLiteral(s.email)).limit(100)) : NONE,
    workflows: fetchRows(db.from("workflows").select("id, title, overall_status, source_type, updated_at").eq("customer_id", id).order("updated_at", { ascending: false }).limit(50)),
    userListings: fetchRows(db.from("user_listings").select("status, created_at").eq("seller_id", id).limit(100)),
    machineListings: fetchRows(db.from("machine_listings").select("status, created_at").eq("created_by", id).limit(100)),
    routeListings: fetchRows(db.from("route_listings").select("status, created_at").eq("created_by", id).limit(100)),
    vendingRequests: fetchRows(db.from("vending_requests").select("id, status, created_at").eq("created_by", id).order("created_at", { ascending: false }).limit(50)),
    partner: fetchRows(db.from("placement_partners").select("onboarding_complete, agreement_signed_at").eq("id", id).limit(1)),
    submissions: fetchRows(db.from("placement_submissions").select("operator_status, created_at").eq("partner_id", id).limit(200)),
    supplier: fetchRows(db.from("manufacturer_partners").select("status, payout_status").eq("id", id).limit(1)),
    coffeeApplication: fetchRows(db.from("coffee_applications").select("status, created_at").eq("operator_id", id).order("created_at", { ascending: false }).limit(1)),
    coffeeOrders: fetchRows(db.from("coffee_orders").select("id, status, created_at").eq("operator_id", id).order("created_at", { ascending: false }).limit(50)),
    saved: fetchRows(db.from("saved_requests").select("id").eq("operator_id", id).limit(500)),
    website: fetchRows(db.from("website_requests").select("id, status, created_at").eq("user_id", id).limit(20)),
  };
}

type Results = { [K in keyof ReturnType<typeof queries>]: Fetched };

async function settle(s: EvidenceSubject): Promise<Results> {
  const q = queries(s);
  const keys = Object.keys(q) as Array<keyof Results>;
  const values = await Promise.all(keys.map((k) => q[k]));
  return Object.fromEntries(keys.map((k, i) => [k, values[i]])) as Results;
}

/** Which evidence families depend on which queries. */
const SOURCE_QUERIES: Record<SourceKey, Array<keyof Results>> = {
  profile: ["profile"],
  financing: ["financing"],
  purchases: ["coolers", "machinesBought", "workflows"],
  workflows: ["workflows"],
  listings: ["userListings", "machineListings", "routeListings"],
  vendingRequests: ["vendingRequests"],
  locator: ["partner", "submissions"],
  supplier: ["supplier"],
  coffee: ["profile", "coffeeApplication", "coffeeOrders"],
  saved: ["saved"],
  website: ["website"],
};

function unavailableSources(r: Results): SourceKey[] {
  return (Object.keys(SOURCE_QUERIES) as SourceKey[]).filter((src) => SOURCE_QUERIES[src].some((k) => !r[k].ok));
}

function lastActivity(r: Results): string | null {
  const all = Object.values(r).flatMap((f) => f.rows);
  return latestTimestamp(all.flatMap((row) => [row.updated_at, row.created_at]));
}

export async function loadCustomerEvidence(s: EvidenceSubject): Promise<CustomerEvidence> {
  const r = await settle(s);
  const profile = r.profile.rows[0] ?? null;
  const listingStatuses = [...r.userListings.rows, ...r.machineListings.rows, ...r.routeListings.rows].map((l) => String(l.status ?? ""));
  return {
    ...emptyEvidence(),
    unavailable: unavailableSources(r),
    profile: mapProfile(profile),
    financing: mapFinancing(r.financing.rows[0]),
    purchases: mapPurchases(r.coolers.rows, r.machinesBought.rows, r.workflows.rows),
    workflows: mapWorkflows(r.workflows.rows),
    listings: mapListings(listingStatuses),
    vendingRequests: mapVendingRequests(r.vendingRequests.rows),
    locator: mapLocator(s.locatorState, r.partner.rows[0], r.submissions.rows),
    supplier: mapSupplier(r.supplier.rows[0]),
    coffee: mapCoffee(r.coffeeApplication.rows[0], profile, r.coffeeOrders.rows),
    saved: { locations: r.saved.rows.length },
    website: mapWebsite(r.website.rows),
    lastActivityAt: lastActivity(r),
  };
}

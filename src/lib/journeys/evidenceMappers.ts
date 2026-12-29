/**
 * Map the customer's own rows (statuses and ids only) to journey evidence.
 * Pure: the server loader selects explicit columns and passes rows here.
 * No application answers, amounts or other confidential payloads are read.
 */
import { locatorProfileComplete, type LocatorProfileFields } from "@/lib/locatorApproval";
import type { ActivityItem, CustomerEvidence, FinancingStatus } from "./types";

export type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const has = (set: ReadonlySet<string>, v: unknown) => set.has(str(v));

// ── Financing ──────────────────────────────────────────────────────────────

const FINANCING = new Set<FinancingStatus>(["submitted", "reviewing", "approved", "denied"]);

export function mapFinancing(latest: Row | undefined): CustomerEvidence["financing"] {
  const status = latest && FINANCING.has(str(latest.status) as FinancingStatus) ? (str(latest.status) as FinancingStatus) : null;
  return {
    status,
    machineId: str(latest?.machine_listing_id) || null,
    documentUploaded: !!latest?.completed_pdf_uploaded_at,
  };
}

// ── Workflows and purchases ────────────────────────────────────────────────

/** Statuses where nothing is moving (same set the Sprint 2 home uses, plus draft). */
const CLOSED = new Set(["completed", "cancelled", "refunded", "expired", "draft"]);
const ATTENTION = new Set(["waiting_on_customer", "pending_payment"]);
/** Workflow sources that represent equipment orders. */
const ORDER_SOURCES = new Set(["machine_listing_purchase", "sales_order", "agreement"]);

function workflowItem(w: Row): ActivityItem {
  return { id: str(w.id), title: str(w.title) || "Order", status: str(w.overall_status), href: `/account/workflows/${str(w.id)}` };
}

export function mapWorkflows(rows: Row[]): CustomerEvidence["workflows"] {
  const locationRequest = rows.find((w) => str(w.source_type) === "location_request");
  return {
    attention: rows.filter((w) => has(ATTENTION, w.overall_status)).slice(0, 5).map(workflowItem),
    open: rows.filter((w) => !has(CLOSED, w.overall_status)).length,
    total: rows.filter((w) => str(w.overall_status) !== "draft").length,
    locationRequest: locationRequest ? str(locationRequest.id) : null,
  };
}

export function mapPurchases(coolers: Row[], machines: Row[], workflows: Row[]): CustomerEvidence["purchases"] {
  const orders = workflows.filter((w) => has(ORDER_SOURCES, w.source_type));
  return {
    confirmed: coolers.filter((c) => str(c.status) === "paid").length + machines.filter((m) => str(m.status) === "completed").length,
    openOrders: orders.filter((w) => !has(CLOSED, w.overall_status)).length,
    deliveredOrders: orders.filter((w) => str(w.overall_status) === "completed").length,
  };
}

// ── Listings (user_listings, machine_listings, route_listings) ─────────────

const LISTING_PENDING = new Set(["pending", "pending_verification", "pending_approval", "pending_review"]);
const LISTING_LIVE = new Set(["active", "approved"]);

export function mapListings(statuses: string[]): CustomerEvidence["listings"] {
  const count = (pred: (s: string) => boolean) => statuses.filter(pred).length;
  return {
    submitted: count((s) => s !== "draft" && s !== ""),
    pending: count((s) => LISTING_PENDING.has(s)),
    changesRequested: count((s) => s === "changes_requested"),
    live: count((s) => LISTING_LIVE.has(s)),
    sold: count((s) => s === "sold"),
    rejected: count((s) => s === "rejected"),
  };
}

// ── Vending requests ───────────────────────────────────────────────────────

export function mapVendingRequests(rows: Row[]): CustomerEvidence["vendingRequests"] {
  const count = (status: string) => rows.filter((r) => str(r.status) === status).length;
  return { total: rows.length, open: count("open"), matched: count("matched"), closed: count("closed"), latestId: rows[0] ? str(rows[0].id) : null };
}

// ── Partners ───────────────────────────────────────────────────────────────

const DECIDED = new Set(["accepted", "rejected"]);

export function mapLocator(state: CustomerEvidence["locator"]["state"], partner: Row | undefined, submissions: Row[]): CustomerEvidence["locator"] {
  return {
    state,
    partner: !!partner,
    partnerOnboarded: partner?.onboarding_complete === true,
    agreementSigned: !!partner?.agreement_signed_at,
    submissions: submissions.length,
    decided: submissions.filter((s) => has(DECIDED, s.operator_status)).length,
  };
}

const PAYOUT_READY = new Set(["verified", "complete"]);

export function mapSupplier(row: Row | undefined): CustomerEvidence["supplier"] {
  return { status: str(row?.status) || null, payoutReady: has(PAYOUT_READY, row?.payout_status) };
}

export function mapCoffee(application: Row | undefined, profile: Row | null, orders: Row[]): CustomerEvidence["coffee"] {
  const unpaid = orders.find((o) => str(o.status) === "awaiting_payment");
  return {
    applied: str(application?.status) === "approved" || str(application?.status) === "pending",
    agreementSigned: profile?.coffee_agreement_signed === true,
    accessEnabled: profile?.coffee_access_enabled === true,
    orders: orders.filter((o) => str(o.status) !== "cancelled").length,
    awaitingPaymentId: unpaid ? str(unpaid.id) : null,
  };
}

export function mapWebsite(rows: Row[]): CustomerEvidence["website"] {
  const find = (status: string) => rows.find((r) => str(r.status) === status);
  return { draftId: str(find("draft")?.id) || null, needsInformationId: str(find("needs_information")?.id) || null };
}

export function mapProfile(profile: Row | null): CustomerEvidence["profile"] {
  return {
    complete: locatorProfileComplete(profile as LocatorProfileFields | null),
    companyName: !!str(profile?.company_name).trim(),
  };
}

/** Latest ISO timestamp among the given values, or null. */
export function latestTimestamp(values: unknown[]): string | null {
  let best: string | null = null;
  for (const v of values) {
    const t = str(v);
    if (t && !Number.isNaN(Date.parse(t)) && (!best || Date.parse(t) > Date.parse(best))) best = t;
  }
  return best;
}

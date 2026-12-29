/**
 * Reusable journey steps and the status mappings behind them. Every
 * record-based state here maps an existing authoritative status; nothing
 * introduces a new business status. Pure module.
 */
import type { EvidenceResult, StepContext, StepDefinition } from "./types";

const done = (label?: string): EvidenceResult => ({ state: "completed", label });
const waiting = (label: string): EvidenceResult => ({ state: "awaiting_review", label });
const action = (label: string, href?: string, cta?: string): EvidenceResult => ({ state: "action_required", label, href, cta });
const notApplicable: EvidenceResult = { state: "unavailable", applicable: false };
const locked = (label: string): EvidenceResult => ({ state: "unavailable", label });

export function accountStep(): StepDefinition {
  return {
    id: "account", title: "Create your free account", description: "Your Vending Connector account is ready to use.",
    href: "/dashboard/profile", cta: "View account", evaluate: () => done("Account created"),
  };
}

export function profileStep(title = "Complete your customer profile"): StepDefinition {
  return {
    id: "profile", title, description: "Your phone number and address, so we can help you faster.",
    href: "/dashboard/profile", cta: "Review my profile", sources: ["profile"],
    evaluate: (c) => (c.evidence.profile.complete ? done("Profile complete") : null),
  };
}

// ── Financing ──────────────────────────────────────────────────────────────

const FINANCING_LABEL = { submitted: "Submitted", reviewing: "Under review", approved: "Approved", denied: "Not approved" } as const;

export function financingSubmitted(c: StepContext): EvidenceResult | null {
  const s = c.evidence.financing.status;
  return s ? done(`Application ${FINANCING_LABEL[s].toLowerCase()}`) : null;
}

/** Submission and the decision are separate milestones. */
export function financingDecision(c: StepContext): EvidenceResult {
  const s = c.evidence.financing.status;
  if (!s) return locked("Available after you apply");
  if (s === "submitted" || s === "reviewing") return waiting(FINANCING_LABEL[s]);
  return done(FINANCING_LABEL[s]);
}

/** The completed-application upload exists only for applicants emailed the lender's form. */
export function financingDocument(c: StepContext): EvidenceResult {
  return c.evidence.financing.documentUploaded ? done("Completed application received") : notApplicable;
}

export function financingOptionStep(): StepDefinition {
  return {
    id: "financing", title: "Review financing options",
    description: "Optional. Skip it if you plan to pay for equipment another way.",
    href: "/services/financing", cta: "See financing options", optional: true,
    milestone: "reviewed_financing", notNeededWhen: ["financing_not_needed"], sources: ["financing"],
    evaluate: financingSubmitted,
  };
}

// ── Equipment ──────────────────────────────────────────────────────────────

export function purchaseRecorded(c: StepContext): EvidenceResult | null {
  return c.evidence.purchases.confirmed > 0 ? done("Purchase recorded") : null;
}

export function orderTracking(c: StepContext): EvidenceResult {
  const p = c.evidence.purchases;
  if (p.openOrders > 0) return { state: "in_progress", label: `${p.openOrders} order${p.openOrders === 1 ? "" : "s"} in progress` };
  if (p.deliveredOrders > 0) return done("Order complete");
  return c.evidence.purchases.confirmed > 0 ? { state: "not_started" } : locked("Available after you order");
}

// ── Requests, listings and workflows ───────────────────────────────────────

export function workflowTracking(c: StepContext): EvidenceResult {
  const w = c.evidence.workflows;
  if (w.total === 0) return notApplicable;
  return w.open > 0 ? { state: "in_progress", label: `${w.open} in progress` } : done("Nothing open right now");
}

export function locationRequestSubmitted(c: StepContext): EvidenceResult | null {
  return c.evidence.workflows.locationRequest ? done("Request submitted") : null;
}

export function vendingRequestSubmitted(c: StepContext): EvidenceResult | null {
  return c.evidence.vendingRequests.total > 0 ? done("Request submitted") : null;
}

/** vending_requests.status: open → operators can respond; matched/closed are end states. */
export function vendingRequestStatus(c: StepContext): EvidenceResult {
  const v = c.evidence.vendingRequests;
  if (v.total === 0) return locked("Available after you submit a request");
  const href = v.latestId ? `/requests/${v.latestId}` : undefined;
  if (v.matched > 0) return { ...done("Matched with an operator"), href };
  if (v.open > 0) return { ...waiting("Open to operators in your area"), href };
  return { ...done("Closed"), href };
}

export function listingSubmitted(c: StepContext): EvidenceResult | null {
  return c.evidence.listings.submitted > 0 ? done("Listing submitted") : null;
}

/** Listing review keeps the existing approval requirement; nothing is published here. */
export function listingReview(c: StepContext): EvidenceResult {
  const l = c.evidence.listings;
  if (l.submitted === 0) return locked("Available after you submit a listing");
  if (l.live + l.sold > 0) return done(l.sold > 0 ? "Sold" : "Listing approved and live");
  if (l.changesRequested > 0) return action("Changes requested", "/my-listings", "Update my listing");
  if (l.pending > 0) return waiting("Waiting for review");
  return action("Not approved. You can post a new listing.", "/post-machine", "Post a listing");
}

/** A live listing is managed from My Listings; a sale is the end state. */
export function listingManagement(c: StepContext): EvidenceResult {
  const l = c.evidence.listings;
  if (l.sold > 0) return done("Sold");
  return l.live > 0 ? { state: "in_progress", label: "Listing live" } : locked("Available once a listing is approved");
}

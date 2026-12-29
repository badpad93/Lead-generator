/**
 * S4-01C shared shapes for guided journeys. Pure types and constants, safe
 * for client bundles.
 *
 * Separation (brief §9): journey definitions (./catalog*), customer
 * activity collection (./server/evidenceLoader), completion evaluation and
 * progress (./progress), recommendation selection (./recommend) and
 * rendering (src/app/dashboard/guide) live in different modules.
 */
import type { AccountKind, Capability } from "@/lib/capabilities/model";
import type { LocatorState } from "@/lib/locatorApproval";
import type { GoalKey } from "./goals";
import type { ExperienceFact } from "./experience";

/** Presentation states, mapped from authoritative statuses (brief §9). */
export type StepState =
  | "not_started"
  | "in_progress"
  | "completed"
  | "awaiting_review"
  | "action_required"
  | "optional"
  | "skipped"
  | "unavailable";

/**
 * Informational or personal milestones a customer may mark done
 * themselves. Authoritative events (approvals, payments, fulfillment,
 * signatures, publication) are deliberately not in this list, so they can
 * only ever be completed by a real record.
 */
export const MILESTONE_KEYS = [
  "learned_how_it_works",
  "reviewed_equipment",
  "reviewed_machines",
  "reviewed_financing",
  "financing_not_needed",
  "owns_equipment",
  "has_location",
  "operating_business",
  "reviewed_locations",
  "reviewed_location_services",
  "reviewed_routes",
  "identified_expansion",
  "reviewed_resources",
  "reviewed_listing_requirements",
  "reviewed_locator_program",
  "reviewed_supplier_program",
  "reviewed_coffee",
  "reviewed_services",
  "reviewed_operators",
] as const;
export type MilestoneKey = (typeof MILESTONE_KEYS)[number];

export function isMilestone(v: unknown): v is MilestoneKey {
  return typeof v === "string" && (MILESTONE_KEYS as readonly string[]).includes(v);
}

/** Record families the evidence loader reads; any may fail independently. */
export type SourceKey =
  | "profile" | "financing" | "purchases" | "workflows" | "listings" | "vendingRequests"
  | "locator" | "supplier" | "coffee" | "saved" | "website";

export type FinancingStatus = "submitted" | "reviewing" | "approved" | "denied";

export interface ActivityItem {
  id: string;
  title: string;
  status: string;
  href: string;
}

/**
 * What the customer has actually done, from their own records only.
 * Statuses and counts, never application answers or other confidential
 * payloads.
 */
export interface CustomerEvidence {
  unavailable: SourceKey[];
  profile: { complete: boolean; companyName: boolean };
  financing: { status: FinancingStatus | null; machineId: string | null; documentUploaded: boolean };
  purchases: { confirmed: number; openOrders: number; deliveredOrders: number };
  workflows: { attention: ActivityItem[]; open: number; total: number; locationRequest: string | null };
  listings: { submitted: number; pending: number; changesRequested: number; live: number; sold: number; rejected: number };
  vendingRequests: { total: number; open: number; matched: number; closed: number; latestId: string | null };
  locator: { state: LocatorState | null; partner: boolean; partnerOnboarded: boolean; agreementSigned: boolean; submissions: number; decided: number };
  supplier: { status: string | null; payoutReady: boolean };
  coffee: { applied: boolean; agreementSigned: boolean; accessEnabled: boolean; orders: number; awaitingPaymentId: string | null };
  saved: { locations: number };
  website: { draftId: string | null; needsInformationId: string | null };
  /** Most recent activity timestamp across the records above (ISO), if any. */
  lastActivityAt: string | null;
}

export interface StepContext {
  evidence: CustomerEvidence;
  capabilities: ReadonlySet<Capability>;
  kind: AccountKind;
  /** The customer's active goals (explicit or suggested). */
  goals: readonly GoalKey[];
}

export interface EvidenceResult {
  state: StepState;
  label?: string;
  href?: string;
  cta?: string;
  /** false: this step does not apply to this customer (excluded from counts). */
  applicable?: boolean;
}

export interface StepDefinition {
  /** Stable id, unique within its journey. */
  id: string;
  title: string;
  description: string;
  href: string;
  cta: string;
  /** Optional steps can be skipped and reactivated; counted unless skipped. */
  optional?: boolean;
  /** Personal/informational milestone the customer may mark done. */
  milestone?: MilestoneKey;
  /** Other personal milestones that also satisfy this step. */
  alsoCompletedBy?: MilestoneKey[];
  /**
   * S4-01D: self-reported facts (src/lib/journeys/experience.ts) that make
   * this step unnecessary. The step is then left out of the counts; it is
   * never marked completed, and records showing activity still win.
   */
  notNeededWhen?: ExperienceFact[];
  /** Locked (still counted) until the account holds this capability. */
  requires?: Capability;
  /** Record families this step reads; if one failed, the step is not judged. */
  sources?: SourceKey[];
  /** Completion from authoritative records. Null: no record-based evidence. */
  evaluate?: (ctx: StepContext) => EvidenceResult | null;
}

export interface JourneyDefinition {
  goal: GoalKey;
  objective: string;
  steps: StepDefinition[];
}

export type CompletedBy = "records" | "you" | null;

export interface StepView {
  id: string;
  title: string;
  description: string;
  href: string;
  cta: string;
  state: StepState;
  label: string;
  optional: boolean;
  applicable: boolean;
  completedBy: CompletedBy;
  milestone: MilestoneKey | null;
  /** S4-01D: left out because of something the customer told us (not skipped by hand). */
  notNeeded: boolean;
  canAcknowledge: boolean;
  canSkip: boolean;
}

export type JourneyStatus = "not_started" | "in_progress" | "awaiting_review" | "action_required" | "completed" | "no_steps";

export interface JourneyProgress {
  goal: GoalKey;
  name: string;
  objective: string;
  steps: StepView[];
  completed: number;
  applicable: number;
  percent: number;
  status: JourneyStatus;
  next: StepView | null;
  /** Some steps could not be judged because a record family failed to load. */
  partial: boolean;
}

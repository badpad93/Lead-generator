/**
 * Rules-based next action (S4-01C brief §11). The first rule that yields
 * something wins:
 *   1 action required  2 resumable work  3 primary journey's next step
 *   4 something pending review  5 another journey's next step
 *   6 a marketplace opportunity  7 discovery
 * Every recommendation says why it was chosen. Locked, unavailable or
 * already-submitted items are never recommended. Pure module.
 */
import { GOALS, type GoalKey } from "./goals";
import type { CustomerEvidence, JourneyProgress } from "./types";

export type NextActionKind = "action_required" | "resume" | "journey" | "pending" | "opportunity" | "discover" | "complete";

export interface NextAction {
  kind: NextActionKind;
  title: string;
  description: string;
  href: string;
  cta: string;
  reason: string;
  goal: GoalKey | null;
}

export interface ResumeItem {
  key: string;
  title: string;
  description: string;
  href: string;
  cta: string;
  /** true: the customer must act before it can move forward. */
  urgent: boolean;
}

type ResumeRule = (e: CustomerEvidence) => ResumeItem[];

const RESUME_RULES: ResumeRule[] = [
  (e) => e.workflows.attention.map((w) => ({
    key: `workflow:${w.id}`, title: w.title, description: w.status === "pending_payment" ? "Payment is due before work can begin." : "Waiting on information from you.",
    href: w.href, cta: w.status === "pending_payment" ? "Review payment" : "See what's needed", urgent: true,
  })),
  (e) => (e.coffee.awaitingPaymentId
    ? [{ key: "coffee-payment", title: "Coffee order awaiting payment", description: "Complete payment so we can process your order.", href: `/coffee/orders/${e.coffee.awaitingPaymentId}`, cta: "Complete payment", urgent: true }]
    : []),
  (e) => (e.website.needsInformationId
    ? [{ key: "website-info", title: "Your website request needs information", description: "Our team asked for a few details.", href: `/website-builder/${e.website.needsInformationId}`, cta: "Add details", urgent: true }]
    : []),
  (e) => (e.listings.changesRequested > 0
    ? [{ key: "listing-changes", title: "Changes requested on your listing", description: "Update your listing so it can be reviewed again.", href: "/my-listings", cta: "Update my listing", urgent: true }]
    : []),
  (e) => (e.locator.state === "incomplete" || e.locator.state === "changes_requested"
    ? [{ key: "locator-application", title: "Finish your locator application", description: "Add the details our team needs to review it.", href: "/complete-profile", cta: "Continue my application", urgent: e.locator.state === "changes_requested" }]
    : []),
  (e) => (e.locator.partner && !e.locator.partnerOnboarded
    ? [{ key: "placement-onboarding", title: "Continue your placement provider application", description: "Pick up where you left off.", href: "/placement/onboarding", cta: "Continue", urgent: false }]
    : []),
  (e) => (e.supplier.status === "draft"
    ? [{ key: "supplier-draft", title: "Continue your supplier application", description: "Your draft is saved.", href: "/manufacturer/apply", cta: "Continue my application", urgent: false }]
    : []),
  (e) => (e.supplier.status === "changes_requested"
    ? [{ key: "supplier-changes", title: "Changes requested on your supplier application", description: "Update your application so it can be reviewed again.", href: "/manufacturer/apply", cta: "Update my application", urgent: true }]
    : []),
  (e) => (e.website.draftId
    ? [{ key: "website-draft", title: "Continue your website request", description: "Your draft is saved.", href: `/website-builder/${e.website.draftId}`, cta: "Continue", urgent: false }]
    : []),
];

/** Real, saved work the customer can pick up. Never placeholders. */
export function resumableItems(e: CustomerEvidence): ResumeItem[] {
  return RESUME_RULES.flatMap((rule) => rule(e));
}

function fromResume(r: ResumeItem, kind: NextActionKind, reason: string): NextAction {
  return { kind, title: r.title, description: r.description, href: r.href, cta: r.cta, reason, goal: null };
}

function fromJourney(j: JourneyProgress, kind: NextActionKind, reason: string): NextAction | null {
  const s = j.next;
  if (!s) return null;
  return { kind, title: s.title, description: s.description, href: s.href, cta: s.cta, reason, goal: j.goal };
}

function pendingAction(journeys: JourneyProgress[]): NextAction | null {
  for (const j of journeys) {
    const s = j.steps.find((x) => x.state === "awaiting_review");
    if (s) {
      return { kind: "pending", title: `${s.title}: ${s.label}`, description: "Our team is reviewing it. The decision will appear here.", href: s.href, cta: s.cta, reason: `Your ${GOALS[j.goal].name} goal is waiting on a review.`, goal: j.goal };
    }
  }
  return null;
}

function actionRequired(journeys: JourneyProgress[], resumables: ResumeItem[]): NextAction | null {
  const urgent = resumables.find((r) => r.urgent);
  if (urgent) return fromResume(urgent, "action_required", "This needs your attention before it can move forward.");
  const j = journeys.find((x) => x.next?.state === "action_required");
  return j ? fromJourney(j, "action_required", `Your ${GOALS[j.goal].name} goal needs your attention.`) : null;
}

export interface NextActionInput {
  /** Active journeys, primary first. */
  journeys: JourneyProgress[];
  resumables: ResumeItem[];
  opportunity: Omit<NextAction, "kind" | "goal"> | null;
  hasGoals: boolean;
}

function discovery(input: NextActionInput): NextAction {
  if (!input.hasGoals) {
    return { kind: "discover", title: "Choose your goals", description: "Tell us what you'd like to accomplish and we'll suggest where to start.", href: "/dashboard/goals", cta: "Choose My Goals", reason: "You haven't told us your goals yet.", goal: null };
  }
  return { kind: "complete", title: "Explore more of Vending Connector", description: "You're up to date on your goals. See everything else the platform offers.", href: "/how-it-works#use-case", cta: "See every service", reason: "There's nothing waiting on you right now.", goal: null };
}

type Rule = (input: NextActionInput) => NextAction | null;

const journeyReason = (j: JourneyProgress) => `The next step in your goal: ${GOALS[j.goal].name}.`;

/** Rules in priority order (see the module comment). */
const RULES: Rule[] = [
  (i) => actionRequired(i.journeys, i.resumables),
  (i) => {
    const resume = i.resumables.find((r) => !r.urgent);
    return resume ? fromResume(resume, "resume", "You started this and haven't finished it yet.") : null;
  },
  (i) => (i.journeys[0] ? fromJourney(i.journeys[0], "journey", journeyReason(i.journeys[0])) : null),
  (i) => pendingAction(i.journeys),
  (i) => i.journeys.slice(1).map((j) => fromJourney(j, "journey", journeyReason(j))).find((a) => a !== null) ?? null,
  (i) => (i.opportunity ? { ...i.opportunity, kind: "opportunity", goal: null } : null),
];

export function nextAction(input: NextActionInput): NextAction {
  for (const rule of RULES) {
    const action = rule(input);
    if (action) return action;
  }
  return discovery(input);
}

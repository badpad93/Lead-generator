/**
 * Journeys for businesses, partners and explorers (S4-01C brief §8 C, G,
 * H, I, J), adapted to existing workflows. Approvals stay with the team:
 * no step here approves, enables or publishes anything. Pure module.
 */
import type { EvidenceResult, JourneyDefinition, StepContext } from "./types";
import { accountStep, profileStep, vendingRequestStatus, vendingRequestSubmitted } from "./stepLibrary";

const done = (label?: string): EvidenceResult => ({ state: "completed", label });
const locked = (label: string): EvidenceResult => ({ state: "unavailable", label });

export const GET_VENDING_SERVICES: JourneyDefinition = {
  goal: "get_vending_services",
  objective: "Request vending for your business and follow the request through.",
  steps: [
    accountStep(),
    {
      id: "business_info", title: "Provide your business information", description: "Your business name, so operators know who they're serving.",
      href: "/dashboard/profile", cta: "Add business details", sources: ["profile", "vendingRequests"],
      evaluate: (c) => (c.evidence.profile.companyName || c.evidence.vendingRequests.total > 0 ? done("Business details provided") : null),
    },
    {
      id: "request", title: "Describe your location and submit your request",
      description: "Where the machines should go and what you'd like. Your service address is entered separately from your personal address.",
      href: "/post-request", cta: "Request vending", sources: ["vendingRequests"], evaluate: vendingRequestSubmitted,
    },
    {
      id: "track", title: "Track your request", description: "See whether operators have responded. Timing depends on operators in your area.",
      href: "/dashboard#my-activity", cta: "View my request", sources: ["vendingRequests"], evaluate: vendingRequestStatus,
    },
    {
      id: "operators", title: "Review operators who serve your area", description: "Optional. Browse the operator directory.",
      href: "/browse-operators", cta: "Find operators", optional: true, milestone: "reviewed_operators",
    },
  ],
};

// ── Locator ────────────────────────────────────────────────────────────────

/** Reading about a program is behind someone who has already applied to it. */
function coveredByApplication(applied: (c: StepContext) => EvidenceResult | null) {
  return (c: StepContext): EvidenceResult | null => (applied(c)?.state === "completed" ? done("Covered by your application") : null);
}

function locatorApplied(c: StepContext): EvidenceResult | null {
  const l = c.evidence.locator;
  if (l.state === "incomplete") return { state: "action_required", label: "Finish your application", href: "/complete-profile", cta: "Finish my application" };
  if (l.state || l.partnerOnboarded) return done("Application submitted");
  return l.partner ? { state: "in_progress", label: "Application started", cta: "Continue my application" } : null;
}

const LOCATOR_DECISION: Record<string, EvidenceResult> = {
  pending: { state: "awaiting_review", label: "Pending review" },
  changes_requested: { state: "action_required", label: "Changes requested", href: "/complete-profile", cta: "Update my application" },
  incomplete: { state: "action_required", label: "Finish your application", href: "/complete-profile", cta: "Finish my application" },
  rejected: { state: "unavailable", label: "Not approved" },
};

function locatorApproval(c: StepContext): EvidenceResult {
  if (c.capabilities.has("locator_tools")) return done("Approved");
  const state = c.evidence.locator.state;
  return (state && LOCATOR_DECISION[state]) || locked("Available after you apply");
}

export const BECOME_LOCATOR: JourneyDefinition = {
  goal: "become_locator",
  objective: "Understand the locator program, apply, and start submitting locations once approved.",
  steps: [
    accountStep(),
    profileStep("Complete your profile information"),
    {
      id: "program", title: "Review the locator program", description: "How locators help operators find placements.",
      href: "/become-a-locator", cta: "Read about the program", milestone: "reviewed_locator_program", sources: ["locator"],
      evaluate: coveredByApplication(locatorApplied),
    },
    {
      id: "apply", title: "Submit your locator application", description: "Apply through the existing placement provider application.",
      href: "/placement/onboarding", cta: "Start my application", sources: ["locator"], evaluate: locatorApplied,
    },
    {
      id: "approval", title: "Approval", description: "Our team reviews every application. Locator tools unlock only after approval.",
      href: "/dashboard", cta: "View status", sources: ["locator"], evaluate: locatorApproval,
    },
    {
      id: "agreement", title: "Sign the placement provider agreement", description: "Part of the existing placement provider onboarding.",
      href: "/placement/agreement", cta: "Review the agreement", sources: ["locator"],
      evaluate: (c) => {
        const l = c.evidence.locator;
        if (!l.partner) return { state: "unavailable", applicable: false };
        return l.agreementSigned ? done("Agreement signed") : null;
      },
    },
    {
      id: "tools", title: "Open your locator tools", description: "Operator requests, submissions and earnings.",
      href: "/placement/contracts", cta: "Open locator tools", requires: "locator_tools", evaluate: () => done("Unlocked"),
    },
    {
      id: "first_submission", title: "Submit your first opportunity", description: "Pick an operator request and submit a location for it.",
      href: "/placement/contracts", cta: "See operator requests", requires: "locator_tools", sources: ["locator"],
      evaluate: (c) => (c.evidence.locator.submissions > 0 ? done("Submitted") : null),
    },
    {
      id: "track", title: "Track your submissions", description: "Optional. See how operators respond.",
      href: "/placement/submissions", cta: "View submissions", optional: true, requires: "locator_tools", sources: ["locator"],
      evaluate: (c) => {
        const l = c.evidence.locator;
        if (l.decided > 0) return done("Operators have responded");
        return l.submissions > 0 ? { state: "awaiting_review", label: "Waiting on operators" } : null;
      },
    },
  ],
};

// ── Supplier ───────────────────────────────────────────────────────────────

const SUPPLIER_DECISION: Record<string, EvidenceResult> = {
  submitted: { state: "awaiting_review", label: "Pending review" },
  pending_review: { state: "awaiting_review", label: "Pending review" },
  changes_requested: { state: "action_required", label: "Changes requested", href: "/manufacturer/apply", cta: "Update my application" },
  approved: done("Approved"),
  active: done("Approved"),
  suspended: locked("Not active"),
  rejected: locked("Not approved"),
  terminated: locked("Not active"),
};

function supplierApplied(c: StepContext): EvidenceResult | null {
  const s = c.evidence.supplier.status;
  if (!s) return null;
  return s === "draft" ? { state: "in_progress", label: "Draft saved", cta: "Continue my application" } : done("Application submitted");
}

function supplierDecision(c: StepContext): EvidenceResult {
  const s = c.evidence.supplier.status;
  return (s && SUPPLIER_DECISION[s]) || locked("Available after you apply");
}

function supplierPayouts(c: StepContext): EvidenceResult | null {
  const s = c.evidence.supplier;
  if (s.status !== "approved" && s.status !== "active") return { state: "unavailable", applicable: false };
  return s.payoutReady ? done("Payouts set up") : null;
}

export const BECOME_SUPPLIER: JourneyDefinition = {
  goal: "become_supplier",
  objective: "Apply as a manufacturer or wholesaler through the existing supplier application.",
  steps: [
    accountStep(),
    {
      id: "company", title: "Complete your company information", description: "Your legal company name and contacts.",
      href: "/manufacturer/apply", cta: "Add company details", sources: ["profile", "supplier"],
      evaluate: (c) => (c.evidence.profile.companyName || c.evidence.supplier.status ? done("Company details provided") : null),
    },
    {
      id: "program", title: "Review supplier participation", description: "What suppliers do on Vending Connector.",
      href: "/services/suppliers", cta: "Read about suppliers", milestone: "reviewed_supplier_program", sources: ["supplier"],
      evaluate: coveredByApplication(supplierApplied),
    },
    {
      id: "apply", title: "Submit your supplier application", description: "Applications are reviewed by our team.",
      href: "/manufacturer/apply", cta: "Start my application", sources: ["supplier"], evaluate: supplierApplied,
    },
    {
      id: "approval", title: "Approval", description: "Supplier tools unlock only after the team approves your application.",
      href: "/manufacturer/apply", cta: "View my application", sources: ["supplier"], evaluate: supplierDecision,
    },
    {
      id: "payouts", title: "Set up payouts", description: "Part of the existing supplier onboarding after approval.",
      href: "/manufacturer/apply", cta: "Set up payouts", sources: ["supplier"], evaluate: supplierPayouts,
    },
    {
      id: "tools", title: "Open your supplier portal", description: "Orders assigned to you for fulfillment.",
      href: "/manufacturer/orders", cta: "Open supplier portal", requires: "supplier", evaluate: () => done("Unlocked"),
    },
  ],
};

// ── Coffee ─────────────────────────────────────────────────────────────────

function coffeeOrder(c: StepContext): EvidenceResult | null {
  const k = c.evidence.coffee;
  if (k.awaitingPaymentId) return { state: "action_required", label: "Payment due", href: `/coffee/orders/${k.awaitingPaymentId}`, cta: "Complete payment" };
  return k.orders > 0 ? done("Order placed") : null;
}

export const COFFEE_SERVICES: JourneyDefinition = {
  goal: "coffee_services",
  objective: "Explore coffee solutions and order through the existing coffee program.",
  steps: [
    profileStep("Review your account information"),
    {
      id: "explore", title: "Explore coffee solutions", description: "Workplace coffee and coffee programs for operators.",
      href: "/services/workplace-coffee", cta: "Explore coffee", milestone: "reviewed_coffee",
      evaluate: (c) => (c.capabilities.has("operator_tools") ? { state: "not_started", href: "/services/coffee" } : null),
    },
    {
      id: "enroll", title: "Enroll in coffee ordering", description: "Apply from your account in a few minutes.",
      href: "/coffee/apply", cta: "Get started with coffee", sources: ["coffee"],
      evaluate: (c) => (c.evidence.coffee.applied || c.evidence.coffee.accessEnabled ? done("Enrolled") : null),
    },
    {
      id: "agreement", title: "Sign the coffee supply agreement", description: "Signed online before your first order.",
      href: "/coffee/agreement", cta: "Review the agreement", sources: ["coffee"],
      evaluate: (c) => {
        const k = c.evidence.coffee;
        if (k.agreementSigned) return done("Agreement signed");
        return k.applied || k.accessEnabled ? null : locked("Available after you enroll");
      },
    },
    {
      id: "first_order", title: "Place your first order", description: "Order coffee and supplies, then reorder any time.",
      href: "/coffee", cta: "Order coffee", requires: "coffee_ordering", sources: ["coffee"], evaluate: coffeeOrder,
    },
  ],
};

// ── Explore ────────────────────────────────────────────────────────────────

export const EXPLORE_PLATFORM: JourneyDefinition = {
  goal: "explore_platform",
  objective: "Look around at your own pace. Choose a more specific goal whenever you're ready.",
  steps: [
    { id: "how", title: "Review How It Works", description: "The platform in a few minutes.", href: "/how-it-works", cta: "Read How It Works", milestone: "learned_how_it_works" },
    { id: "equipment", title: "Explore vending equipment", description: "Machines and smart coolers.", href: "/machines-for-sale", cta: "Browse machines", milestone: "reviewed_equipment" },
    { id: "locations", title: "Explore location opportunities", description: "Businesses looking for vending.", href: "/browse-requests", cta: "Browse locations", milestone: "reviewed_locations" },
    { id: "services", title: "Review vending services", description: "Everything Vending Connector offers.", href: "/how-it-works#use-case", cta: "See every service", milestone: "reviewed_services" },
    { id: "financing", title: "Explore financing information", description: "Optional. How equipment financing works.", href: "/services/financing", cta: "Read about financing", optional: true, milestone: "reviewed_financing" },
    {
      id: "choose", title: "Choose a more specific goal", description: "Optional. When you're ready, tell us what you'd like to accomplish.",
      href: "/dashboard/goals", cta: "Choose my goals", optional: true,
      evaluate: (c) => (c.goals.some((g) => g !== "explore_platform") ? done("Goal chosen") : null),
    },
  ],
};

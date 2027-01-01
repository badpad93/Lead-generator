/**
 * Goal resolution (S4-01C brief §6). Explicit choices always win. Without
 * them, journeys are suggested from where the customer started (signup
 * intent) and what they have already done (their own records). Inferred
 * goals are computed on every read and never stored, so they cannot
 * duplicate, and they never grant anything. Pure module.
 */
import type { AccountKind, Capability } from "@/lib/capabilities/model";
import { goalsFromInterests, sanitizeGoals, type GoalKey } from "./goals";
import type { JourneyPreferences } from "./preferences";
import type { CustomerEvidence } from "./types";

export interface Signals {
  signupIntent: string | null;
  signupNext: string | null;
  evidence: CustomerEvidence;
  kind: AccountKind;
  capabilities: ReadonlySet<Capability>;
}

/** Service slug (S2/S4-01B signup intent) → goal. */
const INTENT_GOALS: Record<string, GoalKey> = {
  financing: "obtain_financing",
  equipment: "purchase_equipment",
  "ai-vending": "purchase_equipment",
  "location-services": "grow_business",
  "location-marketplace": "grow_business",
  "business-vending": "get_vending_services",
  locators: "become_locator",
  coffee: "coffee_services",
  "workplace-coffee": "coffee_services",
  suppliers: "become_supplier",
};

/** Original destination path prefix → goal, for signups without a known intent. */
const PATH_GOALS: Array<[string, GoalKey]> = [
  ["/financing", "obtain_financing"],
  ["/machines-for-sale", "purchase_equipment"],
  ["/vending-trader/sell", "sell_equipment"],
  ["/vending-trader", "purchase_equipment"],
  ["/smart-coolers", "purchase_equipment"],
  ["/request-location", "grow_business"],
  ["/browse-requests", "grow_business"],
  ["/routes-for-sale", "grow_business"],
  ["/post-request", "get_vending_services"],
  ["/get-vending", "get_vending_services"],
  ["/post-machine", "sell_equipment"],
  ["/post-route", "sell_equipment"],
  ["/placement", "become_locator"],
  ["/become-a-locator", "become_locator"],
  ["/coffee", "coffee_services"],
  ["/manufacturer", "become_supplier"],
];

function pathGoal(path: string | null): GoalKey | null {
  if (!path) return null;
  const hit = PATH_GOALS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`));
  return hit ? hit[1] : null;
}

export function goalFromIntent(intent: string | null, next: string | null): GoalKey | null {
  return (intent && INTENT_GOALS[intent]) || pathGoal(next);
}

type Rule = [GoalKey, (s: Signals) => boolean];

/** Same idea as the home's established-operator check: real operating activity. */
function isEstablished(e: CustomerEvidence): boolean {
  return e.purchases.confirmed + e.workflows.total + e.listings.live + e.listings.sold + e.coffee.orders > 0;
}

/** Activity → goal. Each rule reads the customer's own records only. */
/** Operators and locators post requests for other locations, so only other accounts' requests signal wanting service. */
const POSTS_FOR_OTHERS = new Set(["operator", "locator"]);
function wantsVendingService(s: Signals): boolean {
  return s.kind === "business" || (s.evidence.vendingRequests.total > 0 && !POSTS_FOR_OTHERS.has(s.kind));
}

const ACTIVITY_RULES: Rule[] = [
  ["grow_business", (s) => !!s.evidence.workflows.locationRequest || (s.kind === "operator" && isEstablished(s.evidence))],
  ["obtain_financing", (s) => !!s.evidence.financing.status],
  ["get_vending_services", wantsVendingService],
  ["sell_equipment", (s) => s.evidence.listings.submitted > 0],
  ["become_locator", (s) => !!s.evidence.locator.state || s.evidence.locator.partner],
  ["become_supplier", (s) => !!s.evidence.supplier.status],
  ["coffee_services", (s) => s.evidence.coffee.applied || s.evidence.coffee.accessEnabled || s.evidence.coffee.orders > 0],
  ["purchase_equipment", (s) => s.evidence.purchases.confirmed > 0],
];

/** Goals suggested by signals, most specific first, without duplicates. */
export function inferGoals(s: Signals): GoalKey[] {
  const fromIntent = goalFromIntent(s.signupIntent, s.signupNext);
  const fromActivity = ACTIVITY_RULES.filter(([, when]) => when(s)).map(([goal]) => goal);
  return sanitizeGoals([fromIntent, ...fromActivity]);
}

export type GoalSource = "explicit" | "suggested" | "none";

/** Unconfirmed journeys shown at once; further inferred goals become suggestions. */
export const MAX_SUGGESTED_JOURNEYS = 2;

export interface ResolvedGoals {
  active: GoalKey[];
  primary: GoalKey | null;
  source: GoalSource;
  /** Inferred goals the customer has not chosen or removed, offered as suggestions. */
  suggestions: GoalKey[];
  retired: GoalKey[];
}

/** Primary first, then the rest in the customer's order. */
export function orderedGoals(active: GoalKey[], primary: GoalKey | null): GoalKey[] {
  return primary ? [primary, ...active.filter((g) => g !== primary)] : active;
}

function explicitGoals(prefs: JourneyPreferences | null, legacyInterests: unknown): { goals: GoalKey[]; primary: GoalKey | null } | null {
  if (prefs?.goalsUpdatedAt) return { goals: prefs.activeGoals, primary: prefs.primaryGoal };
  const legacy = goalsFromInterests(legacyInterests);
  return legacy.length ? { goals: legacy, primary: legacy.length === 1 ? legacy[0] : null } : null;
}

export function resolveGoals(prefs: JourneyPreferences | null, legacyInterests: unknown, inferred: GoalKey[]): ResolvedGoals {
  const retired = prefs?.retiredGoals ?? [];
  const explicit = explicitGoals(prefs, legacyInterests);
  if (explicit) {
    const suggestions = inferred.filter((g) => !explicit.goals.includes(g) && !retired.includes(g));
    return { active: explicit.goals, primary: explicit.primary, source: explicit.goals.length ? "explicit" : "none", suggestions, retired };
  }
  const candidates = inferred.filter((g) => !retired.includes(g));
  if (!candidates.length) return { active: [], primary: null, source: "none", suggestions: [], retired };
  const active = candidates.slice(0, MAX_SUGGESTED_JOURNEYS);
  return { active, primary: active[0], source: "suggested", suggestions: candidates.slice(MAX_SUGGESTED_JOURNEYS), retired };
}

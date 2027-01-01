/**
 * S4-01D contextual recommendations: a few existing services that pair
 * with what the customer is doing, and the other goals worth exploring.
 * Restrained by design: at most three services, nothing the customer has
 * already done, removed or told us they don't need, and only pages that
 * exist today. No new recommendation platform, no tracking. Pure module.
 */
import { GOAL_KEYS, type GoalKey } from "./goals";
import type { ExperienceSelection } from "./experience";
import type { CustomerEvidence } from "./types";

export type RelatedId =
  | "financing" | "equipment" | "location_help" | "locations" | "routes"
  | "coffee_program" | "website" | "smart_coolers" | "workplace_coffee" | "operators" | "vending_trader";

export interface RelatedItem {
  id: RelatedId;
  title: string;
  reason: string;
  href: string;
}

interface Definition extends Omit<RelatedItem, "id"> {
  /** The goal this service belongs to, if any (hidden when active or removed). */
  goal?: GoalKey;
}

const ITEMS: Record<RelatedId, Definition> = {
  financing: { title: "Equipment financing", reason: "See ways to pay for equipment over time.", href: "/services/financing", goal: "obtain_financing" },
  equipment: { title: "Smart coolers and machines", reason: "Compare equipment for your locations.", href: "/smart-coolers", goal: "purchase_equipment" },
  vending_trader: { title: "Vending Trader", reason: "Used machines for sale, and a place to sell yours.", href: "/vending-trader" },
  location_help: { title: "Location assistance", reason: "Ask our locating team to look for placements for you.", href: "/request-location" },
  locations: { title: "Available locations", reason: "Businesses asking for vending on the marketplace.", href: "/browse-requests" },
  routes: { title: "Routes for sale", reason: "Established routes listed by other operators.", href: "/routes-for-sale" },
  coffee_program: { title: "Commercial coffee program", reason: "Offer coffee service to the businesses you serve.", href: "/services/coffee", goal: "coffee_services" },
  website: { title: "Website services", reason: "A website for your vending business.", href: "/website-builder" },
  smart_coolers: { title: "AI vending and smart coolers", reason: "Grab-and-go smart coolers for your location.", href: "/services/ai-vending" },
  workplace_coffee: { title: "Coffee for your workplace", reason: "Commercial coffee, ordered and reordered from your account.", href: "/services/workplace-coffee", goal: "coffee_services" },
  operators: { title: "Operator directory", reason: "Find vending operators who serve your area.", href: "/browse-operators" },
};

/** What pairs with each goal, most relevant first. */
const PAIRS: Record<GoalKey, RelatedId[]> = {
  start_business: ["equipment", "financing", "location_help"],
  grow_business: ["locations", "vending_trader", "routes", "equipment", "coffee_program", "website"],
  purchase_equipment: ["financing", "vending_trader", "location_help", "website"],
  obtain_financing: ["equipment"],
  get_vending_services: ["smart_coolers", "workplace_coffee", "operators"],
  sell_equipment: [],
  become_locator: [],
  become_supplier: [],
  coffee_services: [],
  explore_platform: ["equipment", "financing", "locations"],
};

export const MAX_RELATED = 3;

export interface RelatedInput {
  /** Active goals, primary first. */
  goals: readonly GoalKey[];
  retired: readonly GoalKey[];
  facts: ExperienceSelection;
  evidence: CustomerEvidence;
}

/** Things already done or declined, by service. */
const SETTLED: Partial<Record<RelatedId, (i: RelatedInput) => boolean>> = {
  financing: (i) => i.facts.financing_not_needed || i.evidence.financing.status !== null,
  location_help: (i) => i.facts.has_location || !!i.evidence.workflows.locationRequest,
  equipment: (i) => i.facts.owns_equipment && !i.goals.includes("grow_business"),
};

function excluded(id: RelatedId, i: RelatedInput): boolean {
  const goal = ITEMS[id].goal;
  if (goal && (i.goals.includes(goal) || i.retired.includes(goal))) return true;
  return SETTLED[id]?.(i) ?? false;
}

export function relatedServices(i: RelatedInput): RelatedItem[] {
  const ids = i.goals.flatMap((g) => PAIRS[g]);
  const unique = ids.filter((id, n) => ids.indexOf(id) === n && !excluded(id, i));
  return unique.slice(0, MAX_RELATED).map((id) => ({ id, ...pick(ITEMS[id]) }));
}

function pick(d: Definition): Omit<RelatedItem, "id"> {
  return { title: d.title, reason: d.reason, href: d.href };
}

/** Goals whose outcome the customer already has or declined, so suggesting them would repeat work. */
function settledGoals(i: Pick<RelatedInput, "facts" | "evidence">): GoalKey[] {
  const out: GoalKey[] = [];
  if (i.facts.financing_not_needed || i.evidence.financing.status !== null) out.push("obtain_financing");
  if (i.facts.operating_business) out.push("start_business");
  return out;
}

/** "Explore more": other goals, suggestions first, without active, removed or settled ones. */
export function exploreGoals(i: RelatedInput & { suggestions: readonly GoalKey[] }, limit = 6): GoalKey[] {
  const skip = new Set<GoalKey>([...i.goals, ...i.retired, ...settledGoals(i)]);
  const ordered = [...i.suggestions, ...GOAL_KEYS.filter((g) => !i.suggestions.includes(g))];
  return ordered.filter((g) => !skip.has(g)).slice(0, limit);
}

/** Every href, for the page-existence test. */
export const RELATED_HREFS = Object.values(ITEMS).map((d) => d.href);

/** Fixed pairings for confirmation screens, where no customer evidence is loaded. */
export function relatedItems(ids: RelatedId[]): RelatedItem[] {
  return ids.map((id) => ({ id, ...pick(ITEMS[id]) }));
}

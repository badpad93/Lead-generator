/**
 * Relevant opportunities (S4-01C brief §17): a deterministic goal →
 * marketplace category mapping over the existing public previews. Only
 * real live inventory is shown; when there is none, the caller shows
 * useful next steps instead of an empty carousel. Pure module.
 */
import type { MarketplacePreviews } from "@/lib/discovery/previewShapes";
import type { GoalKey } from "./goals";

export type OpportunityCategory = keyof MarketplacePreviews;

const GOAL_CATEGORIES: Record<GoalKey, OpportunityCategory[]> = {
  start_business: ["smartCoolers", "machines", "usedMachines", "locations"],
  grow_business: ["locations", "usedMachines", "routes", "machines"],
  purchase_equipment: ["smartCoolers", "usedMachines", "machines"],
  obtain_financing: ["machines", "smartCoolers"],
  sell_equipment: [],
  get_vending_services: [],
  become_locator: ["locatorOpportunities"],
  become_supplier: [],
  coffee_services: [],
  explore_platform: ["locations", "machines", "smartCoolers", "usedMachines", "routes"],
};

export const CATEGORY_META: Record<OpportunityCategory, { title: string; href: string; cta: string }> = {
  locations: { title: "Locations looking for vending", href: "/browse-requests", cta: "Browse all locations" },
  usedMachines: { title: "Used machines on Vending Trader", href: "/vending-trader/browse", cta: "Browse used machines" },
  machines: { title: "New vending machines", href: "/machines-for-sale", cta: "Shop new machines" },
  smartCoolers: { title: "AI smart coolers", href: "/smart-coolers", cta: "See smart coolers" },
  routes: { title: "Routes for sale", href: "/routes-for-sale", cta: "Browse all routes" },
  locatorOpportunities: { title: "Operators looking for locations", href: "/services/locators", cta: "Learn about locating" },
};

export interface OpportunityGroup {
  category: OpportunityCategory;
  title: string;
  href: string;
  cta: string;
  /** Real number of live records in the category. */
  count: number;
}

/** Categories relevant to the goals (primary first), in a stable order. */
export function categoriesFor(goals: GoalKey[]): OpportunityCategory[] {
  const out: OpportunityCategory[] = [];
  for (const g of goals) for (const c of GOAL_CATEGORIES[g]) if (!out.includes(c)) out.push(c);
  return out;
}

/** Up to `max` relevant categories that have live inventory. */
export function selectOpportunities(goals: GoalKey[], previews: MarketplacePreviews, max = 2): OpportunityGroup[] {
  return categoriesFor(goals)
    .filter((c) => previews[c].count > 0 && previews[c].items.length > 0)
    .slice(0, max)
    .map((c) => ({ category: c, ...CATEGORY_META[c], count: previews[c].count }));
}

/** The best opportunity as a recommendation (rule 6), or null. */
export function opportunityAction(groups: OpportunityGroup[]) {
  const g = groups[0];
  if (!g) return null;
  return { title: g.title, description: `${g.count} live on the marketplace right now.`, href: g.href, cta: g.cta, reason: "Matches the goals you chose." };
}

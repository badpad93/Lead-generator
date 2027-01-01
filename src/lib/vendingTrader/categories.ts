/**
 * Customer-facing Vending Trader categories mapped onto the machine_type
 * values already stored on machine_listings. Stored values are never
 * rewritten: each category lists the exact values it covers (the seller
 * form's labels and the older lowercase keys), and anything else, or no
 * type at all, is Other. Pure module.
 */
export type TraderCategoryId =
  | "snack" | "beverage" | "combination" | "smart-coolers" | "frozen" | "coffee" | "micro-markets" | "specialty" | "other";

export interface TraderCategory {
  id: TraderCategoryId;
  title: string;
  /** Singular, for a listing card. */
  label: string;
  blurb: string;
  /** machine_type values in this category. Empty for Other (everything unlisted). */
  storedTypes: readonly string[];
}

export const TRADER_CATEGORIES: readonly TraderCategory[] = [
  { id: "snack", title: "Snack Machines", label: "Snack machine", blurb: "Chips, candy and packaged snacks.", storedTypes: ["Snack", "snack"] },
  { id: "beverage", title: "Beverage Machines", label: "Beverage machine", blurb: "Cans, bottles and cold drinks.", storedTypes: ["Beverage", "beverage"] },
  { id: "combination", title: "Combination Machines", label: "Combination machine", blurb: "Snacks and drinks in one cabinet.", storedTypes: ["Combo", "combo"] },
  { id: "smart-coolers", title: "AI Smart Coolers", label: "AI smart cooler", blurb: "Grab-and-go and AI vending.", storedTypes: ["AI Machine", "ai"] },
  { id: "frozen", title: "Frozen Vending Machines", label: "Frozen machine", blurb: "Ice cream and frozen food.", storedTypes: ["Frozen", "frozen"] },
  { id: "coffee", title: "Coffee Machines", label: "Coffee machine", blurb: "Coffee and hot drinks.", storedTypes: ["Coffee", "coffee"] },
  { id: "micro-markets", title: "Micro Markets", label: "Micro market", blurb: "Open-shelf self-checkout setups.", storedTypes: ["Micro Market", "micro_market"] },
  {
    id: "specialty", title: "Specialty Vending Machines", label: "Specialty machine", blurb: "Fresh food, healthy, PPE and more.",
    storedTypes: ["Specialty", "Cold Food", "Healthy", "healthy", "fresh_food", "personal_care", "electronics", "custom"],
  },
  { id: "other", title: "Other Vending Equipment", label: "Vending equipment", blurb: "Anything that doesn't fit above.", storedTypes: [] },
];

const BY_TYPE = new Map(TRADER_CATEGORIES.flatMap((c) => c.storedTypes.map((t) => [t, c] as const)));
const OTHER = TRADER_CATEGORIES[TRADER_CATEGORIES.length - 1];

export function traderCategory(id: string | null | undefined): TraderCategory | null {
  return TRADER_CATEGORIES.find((c) => c.id === id) ?? null;
}

export function categoryForType(machineType: unknown): TraderCategory {
  return BY_TYPE.get(String(machineType ?? "")) ?? OTHER;
}

interface Filterable {
  in(column: string, values: readonly string[]): this;
  or(filters: string): this;
}

/** SQL form of categoryForType(row.machine_type).id === id. */
export function inCategory<Q extends Filterable>(query: Q, id: TraderCategoryId): Q {
  const types = traderCategory(id)?.storedTypes ?? [];
  if (types.length > 0) return query.in("machine_type", types);
  const known = [...BY_TYPE.keys()].map((t) => `"${t}"`).join(",");
  return query.or(`machine_type.is.null,machine_type.not.in.(${known})`);
}

/**
 * S4-02A: which machine_listings rows belong to Vending Trader (pre-owned
 * resale) and which are new or manufacturer equipment.
 *
 * The rule uses existing columns only, and never guesses. A listing is
 * resale when its seller stated a pre-owned condition AND nothing ties it
 * to the manufacturer program (partner, brand lineup or wholesale price).
 * A missing manufacturer does not make a machine used: with no stated
 * condition it is "unclassified" and stays out of Vending Trader until an
 * administrator records one. Publication is separate and unchanged: buyers
 * only ever see status = 'active'. Pure module.
 */

/** machine_listings.condition values that mean pre-owned (database CHECK constraint). */
export const PRE_OWNED_CONDITIONS = ["like_new", "good", "fair", "for_parts"] as const;
export type PreOwnedCondition = (typeof PRE_OWNED_CONDITIONS)[number];

/** Columns the rule reads. */
export const CLASSIFICATION_COLUMNS = ["condition", "manufacturer_partner_id", "brand_id", "wholesale_price_cents"] as const;

/** Any of these being set ties a listing to the manufacturer program. */
const MANUFACTURER_COLUMNS = ["manufacturer_partner_id", "brand_id", "wholesale_price_cents"] as const;

export type EquipmentClass = "resale" | "manufacturer" | "new" | "unclassified";

export const EQUIPMENT_CLASS_LABELS: Record<EquipmentClass, string> = {
  resale: "Vending Trader resale",
  manufacturer: "Manufacturer equipment",
  new: "New equipment",
  unclassified: "Needs condition",
};

type Row = Partial<Record<(typeof CLASSIFICATION_COLUMNS)[number], unknown>>;

export function isPreOwned(condition: unknown): condition is PreOwnedCondition {
  return (PRE_OWNED_CONDITIONS as readonly unknown[]).includes(condition);
}

export function classifyEquipment(row: Row): EquipmentClass {
  if (MANUFACTURER_COLUMNS.some((c) => row[c] != null)) return "manufacturer";
  if (isPreOwned(row.condition)) return "resale";
  return row.condition === "new" ? "new" : "unclassified";
}

/** The query builder methods the filters below use (any supabase-js select). */
interface Filterable {
  is(column: string, value: null): this;
  in(column: string, values: readonly string[]): this;
  or(filters: string): this;
}

/** SQL form of classifyEquipment(row) === "resale". */
export function onlyResale<Q extends Filterable>(query: Q): Q {
  return MANUFACTURER_COLUMNS.reduce((q, c) => q.is(c, null), query.in("condition", PRE_OWNED_CONDITIONS));
}

/** SQL form of classifyEquipment(row) !== "resale". */
export function exceptResale<Q extends Filterable>(query: Q): Q {
  return query.or(
    ["condition.is.null", `condition.not.in.(${PRE_OWNED_CONDITIONS.join(",")})`, ...MANUFACTURER_COLUMNS.map((c) => `${c}.not.is.null`)].join(","),
  );
}

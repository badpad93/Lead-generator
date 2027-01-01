import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { buildFilter } from "../../../e2e/mock-backend/postgrest.mjs";
import { CLASSIFICATION_COLUMNS, EQUIPMENT_CLASS_LABELS, PRE_OWNED_CONDITIONS, classifyEquipment, exceptResale, onlyResale } from "./classification";
import { TRADER_CATEGORIES, categoryForType, inCategory, traderCategory } from "./categories";
import { CONDITION_COPY, CONDITION_NOTE, conditionCopy } from "./conditions";

type Row = Record<string, unknown>;

/** The real supabase-js builder; nothing is sent, only its URL is read. */
const select = () => createClient("http://127.0.0.1:1", "test-key").from("machine_listings").select("id");

/** Runs a query's filters over rows the way the e2e mock backend does. */
function rowsMatching(query: unknown, rows: Row[]): Row[] {
  const { url } = query as { url: URL };
  return rows.filter(buildFilter(url.searchParams));
}

const plain: Row = { manufacturer_partner_id: null, brand_id: null, wholesale_price_cents: null };
const resale: Row = { ...plain, condition: "good" };

describe("equipment classification", () => {
  it("treats a seller-stated pre-owned condition as resale", () => {
    for (const condition of PRE_OWNED_CONDITIONS) expect(classifyEquipment({ ...plain, condition })).toBe("resale");
  });

  it("keeps new equipment out", () => {
    expect(classifyEquipment({ ...plain, condition: "new" })).toBe("new");
  });

  it("keeps anything tied to the manufacturer program out, whatever its condition", () => {
    for (const [column, value] of [["manufacturer_partner_id", "p1"], ["brand_id", "b1"], ["wholesale_price_cents", 0]] as const) {
      expect(classifyEquipment({ ...resale, [column]: value }), column).toBe("manufacturer");
      expect(classifyEquipment({ ...plain, condition: "new", [column]: value }), column).toBe("manufacturer");
    }
  });

  it("never assumes a machine without a manufacturer is used", () => {
    for (const condition of [null, undefined, "", "used", "refurbished"]) expect(classifyEquipment({ ...plain, condition })).toBe("unclassified");
    expect(EQUIPMENT_CLASS_LABELS.unclassified).toBe("Needs condition");
  });

  it("splits every row between the two SQL filters exactly as the function does", () => {
    const conditions = [...PRE_OWNED_CONDITIONS, "new", "used", null];
    const ties: Row[] = [{}, { manufacturer_partner_id: "p1" }, { brand_id: "b1" }, { wholesale_price_cents: 120000 }];
    const rows: Row[] = [];
    for (const condition of conditions) for (const tie of ties) rows.push({ ...plain, condition, ...tie });
    expect(rowsMatching(onlyResale(select()), rows)).toEqual(rows.filter((r) => classifyEquipment(r) === "resale"));
    expect(rowsMatching(exceptResale(select()), rows)).toEqual(rows.filter((r) => classifyEquipment(r) !== "resale"));
    expect(Object.keys({ ...plain, condition: null }).sort()).toEqual([...CLASSIFICATION_COLUMNS].sort());
  });
});

describe("categories", () => {
  // The seller form's labels and the keys used elsewhere in the app.
  const stored = ["Snack", "Beverage", "Combo", "Coffee", "Micro Market", "Cold Food", "Frozen", "Healthy", "AI Machine", "Specialty", "Other",
    "ai", "snack", "beverage", "combo", "healthy", "coffee", "frozen", "fresh_food", "personal_care", "electronics", "custom", "Ice Cream Robot", "", null];

  it("maps every stored type to exactly one category", () => {
    const expected: Record<string, string> = { Snack: "snack", Combo: "combination", ai: "smart-coolers", "AI Machine": "smart-coolers", "Cold Food": "specialty", "Micro Market": "micro-markets", Other: "other", "Ice Cream Robot": "other" };
    for (const [type, id] of Object.entries(expected)) expect(categoryForType(type).id, type).toBe(id);
    expect(categoryForType(null).id).toBe("other");
    const all = TRADER_CATEGORIES.flatMap((c) => c.storedTypes);
    expect(new Set(all).size).toBe(all.length);
  });

  it("selects in SQL the rows it labels in code", () => {
    const rows = stored.map((machine_type) => ({ machine_type }));
    for (const c of TRADER_CATEGORIES) {
      expect(rowsMatching(inCategory(select(), c.id), rows), c.id).toEqual(rows.filter((r) => categoryForType(r.machine_type).id === c.id));
    }
  });

  it("offers the nine launch categories and no parts marketplace", () => {
    expect(TRADER_CATEGORIES.map((c) => c.title)).toEqual([
      "Snack Machines", "Beverage Machines", "Combination Machines", "AI Smart Coolers", "Frozen Vending Machines",
      "Coffee Machines", "Micro Markets", "Specialty Vending Machines", "Other Vending Equipment",
    ]);
    expect(JSON.stringify(TRADER_CATEGORIES)).not.toMatch(/parts|accessor|component/i);
    expect(traderCategory("parts")).toBeNull();
  });
});

describe("conditions", () => {
  it("labels seller-reported conditions without implying a check or a warranty", () => {
    expect(conditionCopy("like_new")?.label).toBe("Like New");
    for (const v of ["new", "used", null, "toString"]) expect(conditionCopy(v)).toBeNull();
    expect(JSON.stringify(CONDITION_COPY)).not.toMatch(/certif|warrant|inspect|guarantee|verified/i);
    expect(CONDITION_NOTE).toContain("reported by the seller");
  });
});

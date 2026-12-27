import { describe, expect, it } from "vitest";
import {
  PREVIEW_COLUMNS,
  emptyPreviews,
  mapPreviews,
  machineTypeLabels,
  safeImageUrl,
  stateCode,
  toLocationPreview,
  toLocatorOpportunityPreview,
  toMachinePreview,
  toRoutePreview,
  toSmartCoolerPreview,
} from "./previewShapes";
import { HIDDEN_USER_LISTING_FIELDS, HIDDEN_VENDING_REQUEST_FIELDS } from "@/lib/publicListingShapes";

// Every restricted value a real row can carry. None may survive a mapper.
const SECRET = {
  contact_email: "secret-contact@example.test",
  contact_phone: "555-0199",
  contact_name: "Secret Contact",
  decision_maker_name: "Secret Decision Maker",
  location_name: "Secret Business",
  seller_name: "Secret Seller",
  address: "77 Secret Way",
  zip: "78799",
  price: 71717,
  asking_price: 82828,
  buy_now_price: 82829,
  monthly_revenue: 93939,
  wholesale_price_cents: 64646,
  operator_price: 85858,
  partner_payout: 46464,
  platform_fee: 13131,
  operator_business_name: "Secret Operator LLC",
  operator_profile_id: "secret-operator-id",
  created_by: "secret-creator-id",
  seller_id: "secret-seller-id",
  notes: "Secret internal note",
  title: "Secret Seller Title",
  description: "Secret seller description",
  commission_notes: "Secret commission note",
};

const leaks = (out: unknown) => {
  const json = JSON.stringify(out);
  return Object.entries(SECRET).filter(([, v]) => json.includes(String(v)));
};

const ROW = { id: "row-1", city: "Austin", state: "TX", created_at: "2026-12-20T00:00:00.000Z", ...SECRET };

describe("public marketplace previews", () => {
  it("never selects a restricted column", () => {
    const forbidden = [
      ...Object.keys(SECRET),
      ...HIDDEN_VENDING_REQUEST_FIELDS,
      ...HIDDEN_USER_LISTING_FIELDS,
      "profiles",
      "*",
    ];
    for (const [source, list] of Object.entries(PREVIEW_COLUMNS)) {
      const cols = list.split(",").map((c) => c.trim());
      for (const f of forbidden) expect(cols, `${source} selects ${f}`).not.toContain(f);
    }
  });

  it.each([
    ["location", () => toLocationPreview({ ...ROW, location_type: "office", machine_types_wanted: ["snack"] })],
    ["machine", () => toMachinePreview({ ...ROW, machine_make: "Acme", machine_model: "X1", machine_type: "combo", condition: "used" })],
    ["route", () => toRoutePreview({ ...ROW, num_machines: 8, num_locations: 6, includes_equipment: true })],
    ["locator", () => toLocatorOpportunityPreview({ ...ROW, market_city: "Austin", market_state: "TX", locations_needed: 4, locations_filled: 1 })],
  ])("%s previews carry no restricted value even when the row has them", (_name, build) => {
    const out = build();
    expect(out).not.toBeNull();
    expect(leaks(out)).toEqual([]);
  });

  it("shows only the state for a location request (city + type could identify the business)", () => {
    const p = toLocationPreview({ ...ROW, location_type: "hospital", urgency: "asap" })!;
    expect(p).toMatchObject({ title: "Hospital / Medical location", state: "TX", urgent: true });
    expect(JSON.stringify(p)).not.toContain("Austin");
  });

  it("composes titles from structured fields, never seller text", () => {
    expect(toMachinePreview({ ...ROW, machine_type: "snack" })!.title).toBe("Snack machine");
    expect(toMachinePreview({ ...ROW, machine_make: "Acme", machine_model: "X1" })!.title).toBe("Acme X1");
    expect(toRoutePreview({ ...ROW, num_machines: 12 })!.title).toBe("12-machine route");
    expect(toLocatorOpportunityPreview({ ...ROW, market_state: "TX", machine_type: "coffee", locations_needed: 2 })!.title).toBe(
      "Locations needed for coffee / hot drinks machines",
    );
  });

  it("drops rows without a usable place or id, and full locator contracts", () => {
    expect(toLocationPreview({ ...ROW, state: "Texas" })).toBeNull();
    expect(toLocationPreview({ ...ROW, id: 7 })).toBeNull();
    expect(toMachinePreview({ ...ROW, state: "unknown" })).toBeNull();
    expect(toLocatorOpportunityPreview({ ...ROW, market_state: "TX", locations_needed: 3, locations_filled: 3 })).toBeNull();
    expect(toMachinePreview({ ...ROW, city: "Unknown" })!.place).toBe("TX");
  });

  it("keeps only known machine-type labels", () => {
    expect(machineTypeLabels(["snack", "snack", "made-up <b>", "coffee"])).toEqual(["Snack", "Coffee / Hot Drinks"]);
    expect(machineTypeLabels(null)).toEqual([]);
    expect(stateCode(" tx ")).toBe("TX");
  });

  it("only allows images we host", () => {
    expect(safeImageUrl("/videos/poster.jpg")).toBe("/videos/poster.jpg");
    expect(safeImageUrl("https://abc.supabase.co/storage/v1/object/public/x.png")).toContain("abc.supabase.co");
    for (const bad of ["//evil.test/x.png", "http://abc.supabase.co/x.png", "https://evil.test/x.png", "javascript:alert(1)", "", 3]) {
      expect(safeImageUrl(bad), String(bad)).toBeNull();
    }
    const m = toMachinePreview({ ...ROW, image_medium_url: "https://evil.test/a.png", photos: ["https://evil.test/b.png", "/ok.jpg"] })!;
    expect(m.imageUrl).toBe("/ok.jpg");
  });

  it("smart cooler previews leave prices on the catalog page", () => {
    const p = toSmartCoolerPreview({ id: "m1", name: "Cooler", imageUrl: null, bottles: "300 bottles", shelves: "5 shelves", ...{ startingAt: "$4,999", priceCents: 499900 } });
    expect(JSON.stringify(p)).not.toMatch(/4,999|499900/);
    expect(p.specs).toEqual(["300 bottles", "5 shelves"]);
  });

  it("maps up to the limit and starts empty", () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ ...ROW, id: `r${i}` }));
    expect(mapPreviews(rows, toRoutePreview, 3)).toHaveLength(3);
    expect(emptyPreviews().locations).toEqual({ count: 0, items: [] });
  });
});

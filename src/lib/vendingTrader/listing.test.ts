import { describe, expect, it } from "vitest";
import { CARD_COLUMNS, DETAIL_COLUMNS, formatPrice, listedAgo, toCard, toDetail } from "./listing";

const PHOTO = "https://demo.supabase.co/storage/v1/object/public/machines";
const row = {
  id: "90000000-0000-4000-8000-000000000001", title: "  Combo  ", machine_make: "AMS", machine_model: "39", machine_type: "Combo", condition: "good",
  asking_price: "2400.00", city: "Austin", state: "TX", includes_delivery: true, created_at: "2026-12-20T00:00:00.000Z",
  image_main_url: `${PHOTO}/main.webp`, image_medium_url: `${PHOTO}/medium.webp`,
  photos: [`${PHOTO}/1.jpg`, `${PHOTO}/2.jpg`, `${PHOTO}/spec.pdf`, "https://elsewhere.example/x.jpg", 7],
  contact_email: "seller@example.test", contact_phone: "512-555-0000", admin_notes: "internal", wholesale_price_cents: 111, created_by: "seller-id",
  sku: "SN-123", certifications: "UL", description: "Runs well.", machine_year: 2018, quantity: 2, weight_lbs: 700, temperature_zone: "refrigerated",
};

describe("what a buyer sees of a listing", () => {
  it("shows the public facts on a card", () => {
    expect(toCard(row)).toEqual({
      id: row.id, title: "Combo", makeModel: "AMS 39", category: "Combination machine", condition: expect.objectContaining({ label: "Good" }),
      price: 2400, place: "Austin, TX", delivery: true, imageUrl: `${PHOTO}/medium.webp`, listedAt: row.created_at,
    });
  });

  it("never carries seller contact, identity, wholesale price, notes or serials", () => {
    const shown = JSON.stringify([toCard(row), toDetail(row)]);
    for (const secret of ["seller@example.test", "512-555-0000", "internal", "111", "seller-id", "SN-123", "elsewhere.example", "UL"]) expect(shown).not.toContain(secret);
    expect(`${CARD_COLUMNS},${DETAIL_COLUMNS}`).not.toMatch(/contact|created_by|wholesale|admin_notes|sku|serial|profiles|\*/);
  });

  it("copes with an incomplete listing", () => {
    const bare = toDetail({ id: "x", city: "Reno", state: "NV", condition: "fair" });
    expect(bare).toMatchObject({ title: "Vending equipment", makeModel: null, price: null, images: [], documents: [], description: null, quantity: 1 });
    expect(bare.specs).toEqual([{ label: "Equipment type", value: "Vending equipment" }, { label: "Quantity available", value: "1" }]);
    expect(toCard({ id: "x", city: "Statewide", state: "US" }).place).toBe("Nationwide");
  });

  it("puts the optimized main photo first, separates documents and lists only known specs", () => {
    const d = toDetail(row);
    expect(d.images).toEqual([`${PHOTO}/main.webp`, `${PHOTO}/2.jpg`]);
    expect(d.documents).toEqual([`${PHOTO}/spec.pdf`]);
    expect(Object.fromEntries(d.specs.map((s) => [s.label, s.value]))).toEqual({
      "Equipment type": "Combination machine", Manufacturer: "AMS", Model: "39", Year: "2018", "Quantity available": "2", Weight: "700 lb", Temperature: "Refrigerated",
    });
  });

  it("formats prices and ages plainly", () => {
    expect(formatPrice(2400)).toBe("$2,400");
    expect(formatPrice(null)).toBe("Ask for price");
    const now = Date.parse("2027-01-01T12:00:00Z");
    expect(listedAgo("2027-01-01T00:00:00Z", now)).toBe("Listed today");
    expect(listedAgo("2026-12-31T00:00:00Z", now)).toBe("Listed 1 day ago");
    expect(listedAgo("2026-10-01T00:00:00Z", now)).toBe("Listed Oct 2026");
    expect(listedAgo("nonsense", now)).toBeNull();
  });
});

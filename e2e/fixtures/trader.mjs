// Synthetic Vending Trader inventory (S4-02A). Nothing here is a real
// machine, seller or price. The default seed has no eligible used machine,
// which is how the marketplace starts; specs add these themselves.
import { personaId } from "./personas.mjs";

export const TRADER_SECRETS = {
  email: "sentinel-seller@example.test", phone: "512-555-0199", notes: "sentinel admin note", address: "999 Sentinel Street", serial: "SENTINEL-SERIAL-77",
};

export const traderId = (n) => `92000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** One listing; anything not given is a plausible approved resale machine. */
export function traderListing(n, over = {}) {
  return {
    id: traderId(n), created_by: personaId("operator"), title: `Synthetic Machine ${n}`, description: "Synthetic description.", city: "Austin", state: "TX",
    machine_make: "Synthetic", machine_model: `M-${n}`, machine_year: 2019, machine_type: "Snack", condition: "good", quantity: 1, asking_price: 1000 + n * 100,
    includes_card_reader: false, includes_install: false, includes_delivery: false, photos: [], status: "active", buy_now_enabled: false,
    manufacturer_partner_id: null, brand_id: null, wholesale_price_cents: null, image_thumb_url: null, image_medium_url: null, image_main_url: null,
    contact_email: TRADER_SECRETS.email, contact_phone: TRADER_SECRETS.phone, admin_notes: TRADER_SECRETS.notes, seller_address: TRADER_SECRETS.address, sku: TRADER_SECRETS.serial,
    created_at: new Date(Date.UTC(2026, 11, 1 + n)).toISOString(), ...over,
  };
}

const PHOTO = "/videos/smart-coolers-hero-poster.jpg";
const SECOND = "/og-image.png";

/** Eligible: every category, make, condition and seller, with and without photos, one incomplete. */
export const USED = [
  traderListing(1, { title: "AP 113 Snack Machine", machine_make: "Automatic Products", machine_model: "113", machine_type: "Snack", condition: "good", asking_price: 1400, city: "Austin", state: "TX", includes_card_reader: true }),
  traderListing(2, { title: "Royal Vendors 660 Drink Machine", machine_make: "Royal Vendors", machine_model: "660", machine_type: "Beverage", condition: "fair", asking_price: 950, city: "Dallas", state: "TX", includes_delivery: true, delivery_fee_cents: 12500 }),
  traderListing(3, {
    title: "AMS 39 Combo Machine", machine_make: "AMS", machine_model: "39", machine_type: "Combo", condition: "like_new", asking_price: 3200, city: "Tampa", state: "FL",
    includes_delivery: true, includes_install: true, includes_card_reader: true, image_main_url: PHOTO, image_medium_url: PHOTO, photos: [PHOTO, SECOND, "/logo-vc.png"],
    description: "Used in one office for two years.\nBoth coils and the card reader work.", dimensions_text: "39 x 35 x 72 in", weight_lbs: 780, created_by: personaId("newOperator"),
  }),
  traderListing(4, { title: "Smart Cooler, Two Door", machine_make: "Synthetic", machine_model: "SC-2", machine_type: "AI Machine", condition: "like_new", asking_price: 4100, city: "Phoenix", state: "AZ" }),
  traderListing(5, { title: "Fastcorp Ice Cream Machine", machine_make: "Fastcorp", machine_model: "F631", machine_type: "Frozen", condition: "good", asking_price: 2600, city: "Atlanta", state: "GA" }),
  traderListing(6, { title: "Bean to Cup Coffee Machine", machine_make: "Saeco", machine_model: null, machine_type: "Coffee", condition: "fair", asking_price: 1800, city: "Denver", state: "CO" }),
  traderListing(7, { title: "Micro Market Setup", machine_make: null, machine_model: null, machine_type: "Micro Market", condition: "good", asking_price: 5200, city: "Chicago", state: "IL", includes_delivery: true }),
  traderListing(8, { title: "PPE Vending Machine", machine_make: "Automatic Products", machine_model: "PPE", machine_type: "Specialty", condition: "good", asking_price: 2100, city: "Houston", state: "TX" }),
  traderListing(9, { title: "Cabinet for Parts", machine_make: "Royal Vendors", machine_model: null, machine_type: "Other", condition: "for_parts", asking_price: 150, city: "Reno", state: "NV" }),
  // Incomplete: no make, type, price, photo or description.
  traderListing(10, { title: "Older vending machine", machine_make: null, machine_model: null, machine_year: null, machine_type: null, asking_price: null, description: null, city: "Boise", state: "ID", created_by: personaId("newOperator") }),
  ...[11, 12, 13, 14].map((n) => traderListing(n, { title: `Snack Machine Lot ${n}`, city: "San Antonio", state: "TX" })),
];

/** Never on Vending Trader: wrong status, new, manufacturer-linked, no stated condition, no place. */
export const NOT_USED = [
  traderListing(50, { title: "HIDDEN pending", status: "pending" }),
  traderListing(51, { title: "HIDDEN rejected", status: "rejected" }),
  traderListing(52, { title: "HIDDEN sold", status: "sold" }),
  traderListing(53, { title: "HIDDEN inactive", status: "inactive" }),
  traderListing(54, { title: "HIDDEN new", condition: "new" }),
  traderListing(55, { title: "HIDDEN manufacturer", manufacturer_partner_id: "93000000-0000-4000-8000-000000000001" }),
  traderListing(56, { title: "HIDDEN brand", brand_id: "93000000-0000-4000-8000-000000000002" }),
  traderListing(57, { title: "HIDDEN wholesale", wholesale_price_cents: 99000 }),
  traderListing(58, { title: "HIDDEN no condition", condition: null }),
  traderListing(59, { title: "HIDDEN no place", city: "Unknown" }),
];

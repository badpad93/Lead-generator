// Reusable SYNTHETIC test personas for the local end-to-end suite.
// Every address uses the reserved example.test domain; nothing here is real.
export const PASSWORD = "E2e-Local-Only-1!";
/** Emailed non-circumvention link token for the synthetic agreement. */
export const NCA_TOKEN = "e2e0nca0token0000000000000000000000000000000000000000000000000001";

// S4-01E: a complete, valid synthetic contact (10-digit phone, 555-01xx fiction range).
const ADDRESS = { phone: "(512) 555-0100", address: "1 Test Way", city: "Austin", state: "TX", zip: "78701", country: "US" };

/** key -> profile overrides. `role` is the database role the app reads. */
export const PERSONAS = {
  // S4-01E: every new account has its contact details (collected before it exists).
  newOperator: { role: "operator", full_name: "New Operator", ...ADDRESS },
  operator: { role: "operator", full_name: "Established Operator", company_name: "Synthetic Vending LLC", ...ADDRESS },
  pendingLocator: { role: "locator", locator_status: "pending_approval", full_name: "Pending Locator", ...ADDRESS },
  approvedLocator: { role: "locator", locator_status: "approved", full_name: "Approved Locator", ...ADDRESS },
  rejectedLocator: { role: "locator", locator_status: "rejected", full_name: "Rejected Locator", ...ADDRESS },
  coffeeCustomer: { role: "customer", full_name: "Coffee Customer", coffee_access_enabled: true, coffee_agreement_signed: true, ...ADDRESS },
  // The platform has no supplier account type today (manufacturer partners are
  // admin-managed records). This persona is a plain account used to prove a
  // supplier contact gets no staff access; see the coverage matrix.
  supplier: { role: "requestor", full_name: "Supplier Contact", company_name: "Synthetic Machines Inc", ...ADDRESS },
  salesRep: { role: "sales", full_name: "Sales Representative", ...ADDRESS },
  salesLeader: { role: "director_of_sales", full_name: "Director of Sales", ...ADDRESS },
  admin: { role: "admin", full_name: "Platform Administrator", ...ADDRESS },
  // Sprint 2 (appended so earlier persona ids stay stable).
  coffeeOperator: { role: "operator", full_name: "Coffee Operator", company_name: "Synthetic Coffee Co", coffee_access_enabled: true, coffee_agreement_signed: true, ...ADDRESS },
  business: { role: "location_manager", full_name: "Business Manager", company_name: "Synthetic Office Park", ...ADDRESS },
  approvedSupplier: { role: "requestor", full_name: "Approved Supplier", company_name: "Synthetic Equipment Works", ...ADDRESS },
  // S4-01E (appended): an account created before mandatory contact details,
  // through native Google sign-in, with no phone or address.
  legacyIncomplete: { role: "operator", full_name: "Legacy Customer", phone: "", address: "", city: "", state: "", zip: "" },
};

export function personaEmail(key) {
  return `e2e+${key.toLowerCase()}@example.test`;
}

export function personaId(key) {
  const n = Object.keys(PERSONAS).indexOf(key) + 1;
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function profileFor(key) {
  return {
    id: personaId(key), email: personaEmail(key), email_verified: true, verified: false, featured: false,
    created_at: "2026-12-01T00:00:00.000Z", ...PERSONAS[key],
  };
}

function salesFixtures() {
  const rep = personaId("salesRep");
  const leader = personaId("salesLeader");
  return {
    sales_leads: [
      { id: "10000000-0000-4000-8000-000000000001", business_name: "Synthetic Prospect", owner_id: rep, assigned_to: rep, status: "new", created_at: "2026-12-02T00:00:00.000Z" },
      // S4-01 follow-up queue: one overdue follow-up for the rep, and three it must never show them.
      { id: "10000000-0000-4000-8000-000000000002", business_name: "Synthetic Overdue Prospect", contact_name: "Synthetic Contact", phone: "512-555-0170", owner_id: rep, assigned_to: rep, status: "contacted", last_contacted_at: "2026-12-04T15:00:00.000Z", next_followup_at: "2026-12-10T06:00:00.000Z", created_at: "2026-12-03T00:00:00.000Z" },
      { id: "10000000-0000-4000-8000-000000000003", business_name: "Synthetic Team Prospect", owner_id: leader, assigned_to: leader, status: "call_1", last_contacted_at: "2026-12-05T15:00:00.000Z", next_followup_at: "2026-12-11T06:00:00.000Z", created_at: "2026-12-03T00:00:00.000Z" },
      { id: "10000000-0000-4000-8000-000000000004", business_name: "Synthetic Lost Prospect", owner_id: rep, assigned_to: rep, status: "lost", last_contacted_at: "2026-12-05T15:00:00.000Z", next_followup_at: "2026-12-09T06:00:00.000Z", created_at: "2026-12-03T00:00:00.000Z" },
      { id: "10000000-0000-4000-8000-000000000005", business_name: "Synthetic Later Prospect", owner_id: rep, assigned_to: rep, status: "contacted", last_contacted_at: "2026-12-05T15:00:00.000Z", next_followup_at: "2099-01-05T06:00:00.000Z", created_at: "2026-12-03T00:00:00.000Z" },
    ],
    sales_orders: [{
      id: "20000000-0000-4000-8000-000000000001", order_number: "SO-E2E-0001", lead_id: "10000000-0000-4000-8000-000000000001",
      rep_id: rep, created_by: rep, status: "approved", payment_status: "unpaid", total: 4999, deposit_amount: 1000,
      created_at: "2026-12-03T00:00:00.000Z",
    }],
  };
}

/** Sprint 2: records behind the personalized homes and navigation. */
function experienceFixtures() {
  const op = personaId("operator");
  const coffeeOp = personaId("coffeeOperator");
  return {
    storefront_tenants: [{ id: "40000000-0000-4000-8000-000000000001", owner_profile_id: coffeeOp, slug: "synthetic-coffee", status: "approved", display_name: "Synthetic Coffee Co" }],
    coffee_orders: [
      { id: "50000000-0000-4000-8000-000000000001", operator_id: coffeeOp, order_number: "CO-E2E-0001", status: "delivered", total: 240, created_at: "2026-12-05T00:00:00.000Z" },
      { id: "50000000-0000-4000-8000-000000000002", operator_id: personaId("coffeeCustomer"), order_number: "CO-E2E-0002", status: "shipped", total: 96, created_at: "2026-12-06T00:00:00.000Z" },
    ],
    manufacturer_partners: [{ id: personaId("approvedSupplier"), status: "approved", legal_company_name: "Synthetic Equipment Works" }],
    workflows: [{ id: "60000000-0000-4000-8000-000000000001", customer_id: op, title: "Smart cooler installation", workflow_type: "smart_cooler", overall_status: "waiting_on_customer", updated_at: "2026-12-07T00:00:00.000Z" }],
    financing_applications: [{ id: "70000000-0000-4000-8000-000000000001", user_id: op, status: "approved", created_at: "2026-12-02T00:00:00.000Z" }],
  };
}

/**
 * Sprint 3: synthetic marketplace listings behind the public previews.
 * Every restricted field holds a SENTINEL value so tests can prove none of
 * it reaches an anonymous visitor.
 */
export const SENTINELS = {
  contactEmail: "e2e+restricted-contact@example.test",
  contactPhone: "555-0199",
  address: "77 Restricted Way",
  businessName: "Sentinel Business Name",
  decisionMaker: "Sentinel Decision Maker",
  sellerTitle: "Sentinel Seller Title",
  sellerText: "Sentinel seller description",
  operatorName: "Sentinel Operator LLC",
  zip: "78799",
  leadPrice: 71717,
  askingPrice: 82828,
  monthlyRevenue: 93939,
  payout: 64646,
};

export const MARKETPLACE_IDS = {
  request: "80000000-0000-4000-8000-000000000001",
  machine: "81000000-0000-4000-8000-000000000001",
  route: "82000000-0000-4000-8000-000000000001",
  contract: "83000000-0000-4000-8000-000000000001",
};

function marketplaceFixtures() {
  const S = SENTINELS;
  const restricted = { contact_email: S.contactEmail, contact_phone: S.contactPhone, created_by: personaId("operator") };
  const req = (n, extra) => ({
    id: `80000000-0000-4000-8000-00000000000${n}`, title: `${S.sellerTitle} ${n}`, description: S.sellerText, location_name: S.businessName,
    address: S.address, zip: S.zip, decision_maker_name: S.decisionMaker, price: S.leadPrice, city: "Austin", state: "TX",
    location_type: "office", machine_types_wanted: ["snack", "beverage"], urgency: "flexible", status: "open", is_public: true,
    created_at: `2026-12-2${n}T00:00:00.000Z`, ...restricted, ...extra,
  });
  return {
    vending_requests: [
      req(1, { urgency: "asap" }),
      req(2, { location_type: "gym", state: "CA", city: "San Diego", machine_types_wanted: ["healthy"] }),
      req(3, { location_type: "hospital", state: "FL", city: "Tampa" }),
      req(4, { is_public: false, location_type: "school" }),
    ],
    machine_listings: [{
      id: MARKETPLACE_IDS.machine, title: S.sellerTitle, description: S.sellerText, machine_make: "Synthetic", machine_model: "Combo 5000",
      machine_type: "combo", condition: "used", city: "Austin", state: "TX", asking_price: S.askingPrice, buy_now_price: S.askingPrice,
      wholesale_price_cents: S.payout, image_medium_url: "/videos/smart-coolers-hero-poster.jpg", status: "active",
      created_at: "2026-12-20T00:00:00.000Z", ...restricted,
    }],
    route_listings: [{
      id: MARKETPLACE_IDS.route, title: S.sellerTitle, description: S.sellerText, city: "Dallas", state: "TX", num_machines: 12, num_locations: 9,
      monthly_revenue: S.monthlyRevenue, asking_price: S.askingPrice, machine_types: ["snack", "combo"], location_types: [], includes_equipment: true,
      includes_contracts: true, status: "active", created_at: "2026-12-19T00:00:00.000Z", ...restricted,
    }],
    placement_contracts: [{
      id: MARKETPLACE_IDS.contract, title: S.sellerTitle, tier: 2, operator_price: S.askingPrice, partner_payout: S.payout, platform_fee: 100,
      market_state: "TX", market_city: "Houston", machine_type: "snack", contract_type: "multi", locations_needed: 5, locations_filled: 2,
      operator_business_name: S.operatorName, notes: S.sellerText, status: "open", created_at: "2026-12-18T00:00:00.000Z",
    }],
  };
}

/** Fresh in-memory database for the mock backend. */
export function seed() {
  const keys = Object.keys(PERSONAS);
  return {
    auth_users: keys.map((k) => ({ id: personaId(k), email: personaEmail(k), created_at: k === "legacyIncomplete" ? "2025-06-01T00:00:00.000Z" : "2026-12-01T00:00:00.000Z", email_confirmed_at: "2026-12-01T00:00:00.000Z", user_metadata: {}, app_metadata: k === "legacyIncomplete" ? { provider: "google", providers: ["google"] } : {} })),
    profiles: keys.map(profileFor),
    ...salesFixtures(),
    ...experienceFixtures(),
    ...marketplaceFixtures(),
    non_circumvention_agreements: [{
      id: "30000000-0000-4000-8000-000000000001", token: NCA_TOKEN, status: "pending",
      business_name: "Synthetic Cafe", contact_name: "Guest Signer", email: "e2e+signer@example.test",
      created_at: "2026-12-04T00:00:00.000Z",
    }],
    rpc_calls: [],
    signed_urls: [],
  };
}

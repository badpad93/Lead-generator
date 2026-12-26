// Reusable SYNTHETIC test personas for the local end-to-end suite.
// Every address uses the reserved example.test domain; nothing here is real.
export const PASSWORD = "E2e-Local-Only-1!";
/** Emailed non-circumvention link token for the synthetic agreement. */
export const NCA_TOKEN = "e2e0nca0token0000000000000000000000000000000000000000000000000001";

const ADDRESS = { phone: "555-0100", address: "1 Test Way", city: "Austin", state: "TX", zip: "78701", country: "US" };

/** key -> profile overrides. `role` is the database role the app reads. */
export const PERSONAS = {
  newOperator: { role: "operator", full_name: "New Operator", phone: "", address: "", city: "", state: "", zip: "" },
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
  return {
    sales_leads: [{ id: "10000000-0000-4000-8000-000000000001", business_name: "Synthetic Prospect", owner_id: rep, assigned_to: rep, status: "new", created_at: "2026-12-02T00:00:00.000Z" }],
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

/** Fresh in-memory database for the mock backend. */
export function seed() {
  const keys = Object.keys(PERSONAS);
  return {
    auth_users: keys.map((k) => ({ id: personaId(k), email: personaEmail(k), created_at: "2026-12-01T00:00:00.000Z", email_confirmed_at: "2026-12-01T00:00:00.000Z", user_metadata: {} })),
    profiles: keys.map(profileFor),
    ...salesFixtures(),
    ...experienceFixtures(),
    non_circumvention_agreements: [{
      id: "30000000-0000-4000-8000-000000000001", token: NCA_TOKEN, status: "pending",
      business_name: "Synthetic Cafe", contact_name: "Guest Signer", email: "e2e+signer@example.test",
      created_at: "2026-12-04T00:00:00.000Z",
    }],
    rpc_calls: [],
    signed_urls: [],
  };
}

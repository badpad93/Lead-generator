import { test, expect, mockState, tokenFor } from "../support";

const NEW_USER = {
  first_name: "Synthetic", last_name: "Signup", company_name: "", email: "e2e+signup@example.test",
  phone: "512-555-0199", address: "2 Test Way", city: "Austin", state: "TX", zip: "78701", password: "E2e-Local-Only-2!",
};

test("registration creates the account with a self-service role", async ({ request, blockedRequests: _blocked }) => {
  const res = await request.post("/api/auth/signup-email", { data: { ...NEW_USER, role: "locator" } });
  expect(res.status(), await res.text()).toBeLessThan(300);
  const profiles = await mockState<{ email: string; role: string }>(request, "profiles");
  expect(profiles.find((p) => p.email === NEW_USER.email)?.role).toBe("locator");
});

test("registration cannot self-assign a staff role (becomes operator)", async ({ request, blockedRequests: _blocked }) => {
  const res = await request.post("/api/auth/signup-email", { data: { ...NEW_USER, role: "admin" } });
  expect(res.status(), await res.text()).toBeLessThan(300);
  const profiles = await mockState<{ email: string; role: string }>(request, "profiles");
  expect(profiles.find((p) => p.email === NEW_USER.email)?.role).toBe("operator");
});

test("registering an email that already has an account is refused", async ({ request, blockedRequests: _blocked }) => {
  await request.post("/api/auth/signup-email", { data: { ...NEW_USER, role: "operator" } });
  const again = await request.post("/api/auth/signup-email", { data: { ...NEW_USER, role: "operator" } });
  expect(again.status()).toBeGreaterThanOrEqual(400);
});

// S4-01B: location requests need an account. A guest request is refused
// and records nothing; a signed-in request is recorded as before.
test("a guest location request is refused and records nothing", async ({ request, blockedRequests: _blocked }) => {
  const res = await request.post("/api/request-location", {
    data: {
      business_name: "Guest Cafe", contact_name: "Guest Requester", phone: "512-555-0123", email: "e2e+guest@example.test",
      address: "3 Test Way", state: "TX", zip_code: "78701", machine_count: 2, machine_type: "Combo",
    },
  });
  expect(res.status()).toBe(401);
  expect((await res.json()).requires_sign_in).toBe(true);
  const leads = await mockState<{ business_name: string }>(request, "sales_leads");
  expect(leads.some((l) => l.business_name === "Guest Cafe")).toBe(false);
});

test("signed-in location request is recorded as a sales lead (emails are blocked, never sent)", async ({ request, blockedRequests: _blocked }) => {
  const res = await request.post("/api/request-location", {
    headers: { Authorization: `Bearer ${await tokenFor(request, "operator")}` },
    data: {
      business_name: "Synthetic Cafe", contact_name: "Guest Requester", phone: "512-555-0123", email: "e2e+guest@example.test",
      address: "3 Test Way", state: "TX", zip_code: "78701", machine_count: 2, machine_type: "Combo",
    },
  });
  expect(res.status(), await res.text()).toBeLessThan(300);
  const leads = await mockState<{ business_name: string }>(request, "sales_leads");
  expect(leads.some((l) => l.business_name === "Synthetic Cafe")).toBe(true);
});

test("incomplete location request is rejected with a clear error", async ({ request, blockedRequests: _blocked }) => {
  const res = await request.post("/api/request-location", {
    headers: { Authorization: `Bearer ${await tokenFor(request, "operator")}` },
    data: { business_name: "Only A Name" },
  });
  expect(res.status()).toBe(400);
});

import { test, expect, mockState, outbox, tokenFor } from "../support";
import type { APIRequestContext } from "@playwright/test";

// REG-07: every registration becomes one CRM lead and gets one welcome email,
// server-side, with first-touch attribution. Emails are captured by the mock.
const SIGNUP = {
  first_name: "Synthetic", last_name: "Prospect", email: "e2e+prospect@example.test",
  phone: "512-555-0142", address: "4 Test Way", city: "Austin", state: "TX", zip: "78701",
  password: "E2e-Local-Only-3!",
};
const ATTR = encodeURIComponent(JSON.stringify({ utm_source: "newsletter", utm_campaign: "spring", landing: "/financing" }));

type Lead = { email: string; business_name: string; source: string; notes: string; entity_type: string | null };

async function signUp(request: APIRequestContext, extra: Record<string, unknown> = {}) {
  return request.post("/api/auth/signup-email", { data: { ...SIGNUP, role: "operator", ...extra }, headers: { cookie: `vc_attr=${ATTR}` } });
}

async function leadsFor(request: APIRequestContext, email: string): Promise<Lead[]> {
  return (await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === email);
}

test("registration creates exactly one CRM lead with its source, no business name needed", async ({ request, blockedRequests: _blocked }) => {
  expect((await signUp(request)).status()).toBe(200);
  const leads = await leadsFor(request, SIGNUP.email);
  expect(leads).toHaveLength(1);
  expect(leads[0]).toMatchObject({ source: "website_signup", business_name: "Synthetic Prospect", entity_type: "operator" });
  expect(leads[0].notes).toContain("utm_source=newsletter");
  expect(leads[0].notes).toContain("landing=/financing");
});

test("a retried registration creates no second lead and no second email", async ({ request, blockedRequests: _blocked }) => {
  await signUp(request);
  expect((await signUp(request)).status()).toBe(409);
  expect(await leadsFor(request, SIGNUP.email)).toHaveLength(1);
  const mails = (await outbox(request)).filter((m) => m.to === SIGNUP.email);
  expect(mails).toHaveLength(1); // the verification email only
});

test("an email that is already a lead (any letter case) is not duplicated", async ({ request, blockedRequests: _blocked }) => {
  // S4-01B: the request form needs an account; any signed-in caller may
  // submit for a business contact, which is how this earlier lead appears.
  const seeded = await request.post("/api/request-location", {
    headers: { Authorization: `Bearer ${await tokenFor(request, "operator")}` },
    data: { business_name: "Prospect Cafe", contact_name: "Synthetic Prospect", phone: "512-555-0142", email: "E2E+Prospect@Example.test",
      address: "4 Test Way", state: "TX", zip_code: "78701", machine_count: 1, machine_type: "Combo" },
  });
  expect(seeded.ok()).toBe(true);
  await signUp(request);
  const all = (await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === SIGNUP.email);
  expect(all).toHaveLength(1);
});

test("the welcome email arrives once, after the address is verified", async ({ request, blockedRequests: _blocked }) => {
  await signUp(request);
  const verifyMail = (await outbox(request)).find((m) => m.to === SIGNUP.email);
  expect(verifyMail?.subject).toBeTruthy();
  const token = /verify-email\?token=([a-f0-9]+)/.exec(verifyMail?.html ?? "")?.[1];
  expect(token, "verification link in the email").toBeTruthy();

  expect((await request.post("/api/auth/verify-email", { data: { token } })).status()).toBe(200);
  await request.post("/api/auth/verify-email", { data: { token } }); // a repeated click
  const welcomes = (await outbox(request)).filter((m) => m.to === SIGNUP.email && /welcome/i.test(m.subject ?? ""));
  expect(welcomes).toHaveLength(1);
});

test("a locator registration alerts the team immediately", async ({ request, blockedRequests: _blocked }) => {
  await signUp(request, { role: "locator", email: "e2e+newlocator@example.test" });
  const alerts = (await outbox(request)).filter((m) => (m.subject ?? "").startsWith("New Locator Signup"));
  expect(alerts).toHaveLength(1);
  expect(alerts[0].subject).toContain("e2e+newlocator@example.test");
});

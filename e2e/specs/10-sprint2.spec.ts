import { test, expect, signIn, tokenFor, email, mockState } from "../support";

// ONB-06: an applicant whose session ends before submit signs in again and
// finds their answers kept. S4-01B: the form needs an account, so this now
// starts signed in and the session ends (cookies cleared, token refused).
test("financing answers survive the sign-in detour, without the date of birth", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "operator", "/financing?machine=11111111-2222-4333-8444-555555555555");
  await expect(page).toHaveURL(/\/financing\?machine=11111111-2222-4333-8444-555555555555$/);
  const next = page.getByRole("button", { name: "Continue", exact: true });
  await page.getByLabel("Full Name *").fill("Synthetic Operator");
  await page.getByLabel("Email *").fill(email("operator"));
  await page.getByLabel("Phone *").fill("512-555-0150");
  await page.getByLabel("Date of Birth").fill("1990-01-01");
  await page.getByLabel("Citizenship Status").selectOption("US Citizen");
  await next.click();
  await page.getByLabel("Credit Score Range").selectOption("750+");
  await next.click();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await next.click();
  await page.context().clearCookies();
  await page.route("**/api/financing", async (route) => {
    const headers = { ...route.request().headers() };
    delete headers.authorization;
    delete headers.cookie;
    await route.continue({ headers });
  });
  await page.getByRole("button", { name: "Submit Pre-Qualification Application" }).click();

  const link = page.getByRole("link", { name: /Sign in to finish your application/ });
  await expect(link).toBeVisible();
  const stored = await page.evaluate(() => sessionStorage.getItem("vc_financing_draft") ?? "");
  expect(stored).toContain("750+");
  expect(stored).not.toContain("1990");
  await page.unroute("**/api/financing");

  await link.click();
  await expect(page).toHaveURL(/\/login\?redirect=/);
  await page.getByPlaceholder("you@example.com").fill(email("operator"));
  await page.getByPlaceholder("Enter your password").fill("E2e-Local-Only-1!");
  await page.locator('button[type="submit"]').first().click();

  await expect(page).toHaveURL(/\/financing\?machine=11111111-2222-4333-8444-555555555555&resume=1/);
  await expect(page.getByTestId("financing-restored")).toBeVisible();
  await expect(page.getByLabel("Date of Birth")).toHaveValue("");
  await expect(page.getByLabel("Citizenship Status")).toHaveValue("US Citizen");
  expect(await page.evaluate(() => sessionStorage.getItem("vc_financing_draft"))).toBeNull();
  await next.click();
  await expect(page.getByLabel("Credit Score Range")).toHaveValue("750+");
});

// ANA-01: leads from the location request form carry their first touch.
test("a location request lead records where the visitor came from", async ({ request, blockedRequests: _blocked }) => {
  const attr = encodeURIComponent(JSON.stringify({ utm_source: "facebook", landing: "/request-location" }));
  // S4-01B: location requests come from a signed-in account.
  const res = await request.post("/api/request-location", {
    headers: { cookie: `vc_attr=${attr}`, Authorization: `Bearer ${await tokenFor(request, "operator")}` },
    data: { business_name: "Attribution Cafe", contact_name: "Synthetic Owner", phone: "512-555-0160", email: "e2e+attr@example.test",
      address: "9 Test Way", state: "TX", zip_code: "78701", machine_count: 1, machine_type: "Combo" },
  });
  expect(res.ok()).toBe(true);
  const lead = (await mockState<{ email: string; notes: string }>(request, "sales_leads")).find((l) => l.email === "e2e+attr@example.test");
  expect(lead?.notes).toContain("utm_source=facebook");
});

test("the first visit sets a first-party attribution cookie once", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/?utm_source=newsletter&utm_campaign=winter");
  await expect.poll(async () => (await page.context().cookies()).find((c) => c.name === "vc_attr")?.value ?? "").toContain("newsletter");
  await page.goto("/?utm_source=other");
  const value = decodeURIComponent((await page.context().cookies()).find((c) => c.name === "vc_attr")?.value ?? "");
  expect(value).toContain("newsletter");
  expect(value).not.toContain("other");
});

// ANA-01: the conversion report is for admins only.
test("conversion report is admin-only and counts by source", async ({ request, blockedRequests: _blocked }) => {
  const operator = await tokenFor(request, "operator");
  expect((await request.get("/api/admin/analytics/conversions", { headers: { Authorization: `Bearer ${operator}` } })).status()).toBe(403);
  expect((await request.get("/api/admin/analytics/conversions")).status()).toBe(403);

  const admin = await tokenFor(request, "admin");
  const res = await request.get("/api/admin/analytics/conversions?days=30", { headers: { Authorization: `Bearer ${admin}` } });
  expect(res.status()).toBe(200);
  const report = await res.json();
  expect(report.days).toBe(30);
  expect(report.registrations.total).toBeGreaterThanOrEqual(0);
  expect(report.leads.bySource).toBeTruthy();
});

test("admins can open the Conversions tab", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "admin", "/admin");
  await page.getByRole("button", { name: "Conversions" }).click();
  await expect(page.getByTestId("conversions")).toContainText("Leads by first-touch channel");
  await expect(page.getByTestId("lead-generator-usage")).toContainText("Lead Generator usage");
});

// REV-01: usage report is read-only and admin-only.
test("Lead Generator usage report is admin-only", async ({ request, blockedRequests: _blocked }) => {
  const operator = await tokenFor(request, "operator");
  expect((await request.get("/api/admin/lead-generator/usage", { headers: { Authorization: `Bearer ${operator}` } })).status()).toBe(403);
  const admin = await tokenFor(request, "admin");
  const res = await request.get("/api/admin/lead-generator/usage?days=7", { headers: { Authorization: `Bearer ${admin}` } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ days: 7, totals: { runs: expect.any(Number) } });
});

// REV-03: a location request reaches the placement marketplace only when an admin publishes it (flag off by default).
test("admins publish a location request to the marketplace, once", async ({ request, blockedRequests: _blocked }) => {
  const seeded = (await mockState(request, "placement_contracts")).length;
  await request.post("/api/request-location", {
    headers: { Authorization: `Bearer ${await tokenFor(request, "operator")}` },
    data: { business_name: "Marketplace Cafe", contact_name: "Synthetic Owner", phone: "512-555-0170", email: email("operator"),
      address: "5 Test Way", state: "TX", zip_code: "78701", machine_count: 2, machine_type: "Combo" },
  });
  const workflows = (await mockState<{ id: string; workflow_type: string }>(request, "workflows")).filter((w) => w.workflow_type === "location_services");
  expect(workflows.length, "intake spawns a location services workflow").toBeGreaterThan(0);
  expect(await mockState(request, "placement_contracts"), "nothing published automatically").toHaveLength(seeded);

  const wf = workflows[0].id;
  const operator = await tokenFor(request, "operator");
  expect((await request.post(`/api/workflows/${wf}/publish-marketplace`, { headers: { Authorization: `Bearer ${operator}` } })).status()).toBe(403);

  const admin = await tokenFor(request, "admin");
  const first = await request.post(`/api/workflows/${wf}/publish-marketplace`, { headers: { Authorization: `Bearer ${admin}` } });
  expect(first.status(), await first.text()).toBe(200);
  const again = await request.post(`/api/workflows/${wf}/publish-marketplace`, { headers: { Authorization: `Bearer ${admin}` } });
  expect((await again.json()).created).toBe(false);
  expect(await mockState(request, "placement_contracts")).toHaveLength(seeded + 1);
});

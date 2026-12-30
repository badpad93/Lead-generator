import { test, expect, signIn, tokenFor, id, email, mockState, outbox } from "../support";
import type { APIRequestContext } from "@playwright/test";
import { PASSWORD } from "../fixtures/personas.mjs";

// ONB-01: locators see one of five statuses; the team can approve, ask for
// changes (with a note) or reject; a fixed application returns to review.
async function decide(request: APIRequestContext, body: Record<string, unknown>) {
  const token = await tokenFor(request, "admin");
  return request.patch(`/api/admin/users/${id("pendingLocator")}`, { data: body, headers: { Authorization: `Bearer ${token}` } });
}

test("only the five known statuses are accepted, and changes need a note", async ({ request, blockedRequests: _blocked }) => {
  expect((await decide(request, { locator_status: "superuser" })).status()).toBe(400);
  expect((await decide(request, { locator_status: "changes_requested" })).status()).toBe(400);
  const token = await tokenFor(request, "operator");
  const res = await request.patch(`/api/admin/users/${id("pendingLocator")}`, { data: { locator_status: "approved" }, headers: { Authorization: `Bearer ${token}` } });
  expect(res.status()).toBe(403);
});

test("requesting changes emails the note, shows it on the dashboard, and resubmitting returns to review", async ({ page, request, blockedRequests: _blocked }) => {
  const note = "Please add the business name you operate under.";
  expect((await decide(request, { locator_status: "changes_requested", locator_review_note: note })).status()).toBe(200);

  const mail = (await outbox(request)).find((m) => m.to === email("pendingLocator") && /changes needed/i.test(m.subject ?? ""));
  expect(mail?.html).toContain("business name you operate under");
  const audit = (await mockState<{ action: string; entity_id: string }>(request, "audit_logs")).filter((a) => a.action === "locator_status_changed");
  expect(audit.map((a) => a.entity_id)).toContain(id("pendingLocator"));

  await signIn(page, "pendingLocator", "/dashboard");
  const status = page.getByTestId("locator-status");
  await expect(status).toHaveAttribute("data-state", "changes_requested");
  await expect(status).toContainText("Changes requested");
  await expect(status).toContainText(note);

  const token = await tokenFor(request, "pendingLocator");
  const res = await request.patch("/api/auth/me", { data: { company_name: "Synthetic Placements LLC" }, headers: { Authorization: `Bearer ${token}` } });
  expect((await res.json()).locator_status).toBe("pending_approval");
  const alerts = (await outbox(request)).filter((m) => /New Locator Signup/.test(m.subject ?? "") && /resubmitted/.test(m.subject ?? ""));
  expect(alerts).toHaveLength(1);

  await page.reload();
  await expect(page.getByTestId("locator-status")).toHaveAttribute("data-state", "pending");
  await expect(page.getByTestId("locator-status")).not.toContainText(note);
});

test("approval emails the locator and the dashboard offers operator requests", async ({ page, request, blockedRequests: _blocked }) => {
  expect((await decide(request, { locator_status: "approved" })).status()).toBe(200);
  expect((await outbox(request)).some((m) => m.to === email("pendingLocator") && /approved/i.test(m.subject ?? ""))).toBe(true);

  await signIn(page, "pendingLocator", "/dashboard");
  const status = page.getByTestId("locator-status");
  await expect(status).toHaveAttribute("data-state", "approved");
  await expect(status.getByRole("link", { name: /See operator requests/ })).toHaveAttribute("href", "/browse-requests");
});

test("an approved locator who asks for changes stays locked out of locator tools", async ({ page, request, blockedRequests: _blocked }) => {
  await decide(request, { locator_status: "changes_requested", locator_review_note: "Update your phone number." });
  await signIn(page, "pendingLocator", "/tools/lead-generator");
  await expect(page).toHaveURL(/\/dashboard/);
});

// S4-01E: missing contact details are now completed before any protected
// page (the same five fields make a locator application incomplete), so
// the application becomes reviewable as soon as they are saved.
test("an incomplete application completes its contact details first, then is pending review", async ({ page, request, blockedRequests: _blocked }) => {
  const token = await tokenFor(request, "pendingLocator");
  await request.patch("/api/auth/me", { data: { phone: "" }, headers: { Authorization: `Bearer ${token}` } });
  await page.goto("/login?redirect=%2Fdashboard");
  await page.getByPlaceholder("you@example.com").fill(email("pendingLocator"));
  await page.getByPlaceholder("Enter your password").fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await expect(page).toHaveURL(/\/complete-account\?next=%2Fdashboard/);
  await expect(page.getByLabel("Phone Number")).toHaveValue("");
  await expect(page.getByLabel("Street Address")).toHaveValue("1 Test Way");
  await page.getByLabel("Phone Number").fill("512-555-0188");
  await page.getByRole("button", { name: "Save and Continue" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("locator-status")).toHaveAttribute("data-state", "pending");
});

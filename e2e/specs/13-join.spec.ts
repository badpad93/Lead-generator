import { test, expect, signIn, email, mockState, outbox } from "../support";
import type { APIRequestContext, Page } from "@playwright/test";
import { PASSWORD } from "../fixtures/personas.mjs";

// Sprint 3: contextual registration. A signed-out visitor who opens a gated
// marketplace page sees what an account unlocks, and both signup and sign-in
// return them to that page with its filters, intent, attribution and rep
// credit intact. Synthetic data only.

const NEWCOMER = { first: "Synthetic", last: "Joiner", email: "e2e+joiner@example.test" };
type Profile = { email: string; referring_sales_rep_name: string | null; role: string };
type AuthUser = { email: string; user_metadata: Record<string, unknown> };
type Lead = { email: string; notes: string | null };

async function expectSignupRecords(request: APIRequestContext) {
  const profile = (await mockState<Profile>(request, "profiles")).find((p) => p.email === NEWCOMER.email);
  expect(profile?.referring_sales_rep_name).toBe("Jane Rep");
  expect(profile?.role, "no elevated role is granted").toBe("operator");
  const user = (await mockState<AuthUser>(request, "auth_users")).find((u) => u.email === NEWCOMER.email);
  expect(user?.user_metadata).toMatchObject({ signup_intent: "location-marketplace" });
  const lead = (await mockState<Lead>(request, "sales_leads")).find((l) => l.email?.toLowerCase() === NEWCOMER.email);
  expect(lead?.notes).toContain("utm_source=newsletter");
  expect(lead?.notes).toContain("landing=/browse-requests");
}

async function verifyAndSignIn(page: Page, request: APIRequestContext) {
  const verifyMail = (await outbox(request)).find((m) => m.to === NEWCOMER.email);
  const token = /verify-email\?token=([a-f0-9]+)/.exec(verifyMail?.html ?? "")?.[1];
  expect(token, "verification link").toBeTruthy();
  await page.goto(`/verify-email?token=${token}`);
  await page.getByRole("link", { name: "Sign In" }).click();
  await page.getByPlaceholder("you@example.com").fill(NEWCOMER.email);
  await page.getByPlaceholder("Enter your password").fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
}

test("a gated location page explains what an account unlocks", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/browse-requests?state=TX&urgency=asap");
  await expect(page).toHaveURL(/\/join\?/);
  const panel = page.getByTestId("join-panel");
  await expect(panel).toHaveAttribute("data-context", "locations");
  await expect(panel.getByRole("heading", { name: "Find Your Next Vending Location" })).toBeVisible();
  for (const b of ["Explore available opportunities", "Save locations", "Request location assistance", "Manage your expansion"]) {
    await expect(page.getByTestId("join-benefits")).toContainText(b);
  }
  await expect(page.getByTestId("join-signup")).toHaveAttribute(
    "href",
    "/signup?intent=location-marketplace&next=%2Fbrowse-requests%3Fstate%3DTX%26urgency%3Dasap",
  );
  await expect(page.getByTestId("join-signin")).toHaveAttribute("href", "/login?redirect=%2Fbrowse-requests%3Fstate%3DTX%26urgency%3Dasap");
  await expect(page.getByRole("link", { name: "See how it works" })).toHaveAttribute("href", "/how-it-works#location-marketplace");

  await page.goto("/machines-for-sale");
  await expect(page.getByRole("heading", { name: "Explore Equipment for Your Business" })).toBeVisible();
  await expect(page.getByTestId("join-benefits")).toContainText("Explore financing");

  await page.goto("/dashboard");
  await expect(page, "member areas keep the plain login").toHaveURL(/\/login\?redirect=%2Fdashboard/);
});

test("registering from a gated page returns to it with filters, intent, attribution and rep credit", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto("/browse-requests?state=TX&utm_source=newsletter&rep=Jane%20Rep");
  await expect(page).toHaveURL(/\/join\?/);
  await page.getByTestId("join-signup").click();
  await expect(page).toHaveURL(/\/signup\?intent=location-marketplace&next=.*&rep=Jane%20Rep/);

  const form = page.locator("form");
  await expect(form.locator("input:not([type=hidden])"), "still the four-field signup").toHaveCount(4);
  await page.getByLabel("First name").fill(NEWCOMER.first);
  await page.getByLabel("Last name").fill(NEWCOMER.last);
  await page.getByLabel("Email").fill(NEWCOMER.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create Your Free Account" }).click();
  await expect(page).toHaveURL(/\/check-email/);

  await expectSignupRecords(request);
  await verifyAndSignIn(page, request);

  await expect(page).toHaveURL(/\/welcome/);
  await expect(page.locator('[data-interest="find_locations"]')).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/browse-requests\?state=TX&utm_source=newsletter&rep=Jane(%20|\+)Rep$/);
});

test("an existing member signs in from the prompt and lands on the listing they chose", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/machines-for-sale/81000000-0000-4000-8000-000000000009");
  await page.getByTestId("join-signin").click();
  await page.getByPlaceholder("you@example.com").fill(email("operator"));
  await page.getByPlaceholder("Enter your password").fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await expect(page).toHaveURL(/\/machines-for-sale\/81000000-0000-4000-8000-000000000009$/);
});

test("signed-in visitors skip the prompt and go where they were headed", async ({ page, blockedRequests: _blocked }) => {
  await signIn(page, "operator");
  await page.goto("/join?next=%2Fbrowse-requests%3Fstate%3DTX");
  await expect(page).toHaveURL(/\/browse-requests\?state=TX$/);
  await page.goto("/login?redirect=%2Fsaved-requests");
  await expect(page).toHaveURL(/\/saved-requests$/);
  await page.goto("/join?next=https%3A%2F%2Fevil.test%2F");
  await expect(page, "never off-site").toHaveURL(/\/dashboard/);
});

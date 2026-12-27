import { test, expect, signIn, email, mockState, outbox, fillSignupContact } from "../support";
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

const CATEGORY_PAGES: Array<{ path: string; context: string; headline: string; intent: string | null }> = [
  { path: "/browse-requests?state=FL", context: "locations", headline: "Find Your Next Vending Location", intent: "location-marketplace" },
  { path: "/machines-for-sale?type=combo", context: "equipment", headline: "Explore Equipment for Your Business", intent: "equipment" },
  { path: "/routes-for-sale", context: "routes", headline: "Find an Established Vending Route", intent: null },
  { path: "/browse-operators", context: "operators", headline: "Find a Vending Operator Near You", intent: "business-vending" },
  { path: "/post-request", context: "business", headline: "Get Vending at Your Location", intent: "business-vending" },
  { path: "/coffee/apply", context: "coffee", headline: "Add Commercial Coffee to Your Business", intent: "coffee" },
  { path: "/placement", context: "locator", headline: "Earn by Finding Vending Locations", intent: "locators" },
];

test("every marketplace category asks in its own words and signs up toward the page that was asked for", async ({ page, blockedRequests: _blocked }) => {
  for (const c of CATEGORY_PAGES) {
    await page.goto(c.path);
    const panel = page.getByTestId("join-panel");
    await expect(panel, c.path).toHaveAttribute("data-context", c.context);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.headline);
    const href = new URL((await page.getByTestId("join-signup").getAttribute("href")) ?? "", "http://x");
    expect(href.pathname).toBe("/signup");
    expect(href.searchParams.get("next"), c.path).toBe(c.path);
    expect(href.searchParams.get("intent"), c.path).toBe(c.intent);
    const signin = new URL((await page.getByTestId("join-signin").getAttribute("href")) ?? "", "http://x");
    expect(signin.searchParams.get("redirect"), c.path).toBe(c.path);
  }
});

test("registering from a gated page returns to it with filters, intent, attribution and rep credit", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto("/browse-requests?state=TX&utm_source=newsletter&rep=Jane%20Rep");
  await expect(page).toHaveURL(/\/join\?/);
  await page.getByTestId("join-signup").click();
  await expect(page).toHaveURL(/\/signup\?intent=location-marketplace&next=.*&rep=Jane%20Rep/);

  const form = page.locator("form");
  await expect(form.locator("input:not([type=hidden])"), "the standard signup form, nothing extra").toHaveCount(9);
  await page.getByLabel("First name").fill(NEWCOMER.first);
  await page.getByLabel("Last name").fill(NEWCOMER.last);
  await page.getByLabel("Email").fill(NEWCOMER.email);
  await fillSignupContact(page);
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

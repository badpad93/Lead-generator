import { test, expect, signIn, email, mockState, outbox, fillSignupAddress, SIGNUP_CONTACT } from "../support";
import type { APIRequestContext, Page } from "@playwright/test";
import { PASSWORD } from "../fixtures/personas.mjs";

// Sprint 3: contextual registration. A signed-out visitor who opens a gated
// marketplace page sees what an account unlocks, and both signup and sign-in
// return them to that page with its filters, intent, attribution and rep
// credit intact. Synthetic data only. (S4-01B: now inside the signup wizard.)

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
  // S4-01B: the confirmation is wizard step 3; its own link (the header also has "Sign in").
  await page.getByTestId("wizard-verified").getByRole("link", { name: "Sign In" }).click();
  await expect(page.getByRole("heading", { name: "Welcome Back" })).toBeVisible();
  await page.getByPlaceholder("you@example.com").fill(NEWCOMER.email);
  await page.getByPlaceholder("Enter your password").fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
}

// S4-01B: the /join interstitial is superseded. A signed-out visitor goes
// straight into the "Let's Get Started" wizard, worded for the page they
// asked for (lead line + that page's benefits), with the same destination,
// intent, attribution and rep credit. The headline/panel assertions below
// moved to the wizard's copy; the destination assertions are unchanged.

test("a gated location page explains what an account unlocks", async ({ page, blockedRequests: _blocked }) => {
  await page.goto("/browse-requests?state=TX&urgency=asap");
  await expect(page).toHaveURL(/\/signup\?intent=location-marketplace&next=%2Fbrowse-requests%3Fstate%3DTX%26urgency%3Dasap$/);
  const wizard = page.getByTestId("onboarding-wizard");
  await expect(wizard).toHaveAttribute("data-topic", "locations");
  await expect(wizard.getByRole("heading", { name: "Let's Get Started" })).toBeVisible();
  await expect(wizard).toContainText("Create your free account to explore vending opportunities and find your next location.");
  for (const b of ["Explore available opportunities", "Save locations", "Request location assistance", "Manage your expansion"]) {
    await expect(page.getByTestId("join-benefits")).toContainText(b);
  }
  await expect(page.getByTestId("wizard-signin")).toHaveAttribute("href", "/login?redirect=%2Fbrowse-requests%3Fstate%3DTX%26urgency%3Dasap");

  await page.goto("/machines-for-sale");
  await expect(page.getByTestId("onboarding-wizard")).toContainText("Create your free account to browse vending machines, compare equipment and explore purchasing options.");
  await expect(page.getByTestId("join-benefits")).toContainText("Explore financing");

  await page.goto("/dashboard");
  await expect(page, "member areas keep the plain login").toHaveURL(/\/login\?redirect=%2Fdashboard/);

  // Older /join links still work: they forward to the same wizard.
  await page.goto("/join?next=%2Fbrowse-requests%3Fstate%3DTX&rep=Jane%20Rep");
  await expect(page).toHaveURL(/\/signup\?intent=location-marketplace&next=%2Fbrowse-requests%3Fstate%3DTX&rep=Jane(%20|\+)Rep$/);
  await page.goto("/join?next=https%3A%2F%2Fevil.test%2F");
  await expect(page, "never off-site").toHaveURL(/\/signup$/);
});

const CATEGORY_PAGES: Array<{ path: string; topic: string; lead: string; intent: string | null }> = [
  { path: "/browse-requests?state=FL", topic: "locations", lead: "find your next location", intent: "location-marketplace" },
  { path: "/machines-for-sale?type=combo", topic: "machines", lead: "browse vending machines", intent: "equipment" },
  { path: "/routes-for-sale", topic: "routes", lead: "explore available vending routes", intent: null },
  { path: "/browse-operators", topic: "business", lead: "request vending services for your business", intent: "business-vending" },
  { path: "/post-request", topic: "business", lead: "request vending services for your business", intent: "business-vending" },
  { path: "/coffee/apply", topic: "coffee", lead: "explore coffee solutions", intent: "coffee" },
  { path: "/placement", topic: "locator", lead: "get started as a Vending Connector locator", intent: "locators" },
  { path: "/financing?machine=11111111-2222-4333-8444-555555555555", topic: "financing", lead: "explore financing options", intent: "financing" },
  { path: "/request-location", topic: "locations", lead: "find your next location", intent: "location-services" },
];

test("every gated page asks in its own words and signs up toward the page that was asked for", async ({ page, blockedRequests: _blocked }) => {
  for (const c of CATEGORY_PAGES) {
    await page.goto(c.path);
    const wizard = page.getByTestId("onboarding-wizard");
    await expect(wizard, c.path).toHaveAttribute("data-topic", c.topic);
    await expect(wizard).toContainText(c.lead);
    const url = new URL(page.url());
    expect(url.pathname).toBe("/signup");
    expect(url.searchParams.get("next"), c.path).toBe(c.path);
    expect(url.searchParams.get("intent"), c.path).toBe(c.intent);
    const signin = new URL((await page.getByTestId("wizard-signin").getAttribute("href")) ?? "", "http://x");
    expect(signin.searchParams.get("redirect"), c.path).toBe(c.path);
  }
});

test("registering from a gated page returns to it with filters, intent, attribution and rep credit", async ({ page, request, blockedRequests: _blocked }) => {
  await page.goto("/browse-requests?state=TX&utm_source=newsletter&rep=Jane%20Rep");
  await expect(page).toHaveURL(/\/signup\?intent=location-marketplace&next=.*&rep=Jane(%20|\+)Rep.*utm_source=newsletter/);

  await expect(page.getByTestId("wizard-account").locator("input:not([type=hidden])"), "step 1: name, email, phone, password").toHaveCount(5);
  await page.getByLabel("First name").fill(NEWCOMER.first);
  await page.getByLabel("Last name").fill(NEWCOMER.last);
  await page.getByLabel("Email").fill(NEWCOMER.email);
  await page.getByLabel("Phone number").fill(SIGNUP_CONTACT.phone);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByTestId("wizard-contact").locator("input:not([type=hidden])"), "step 2: the four address fields").toHaveCount(4);
  await fillSignupAddress(page);
  await page.getByRole("button", { name: "Create My Free Account" }).click();
  await expect(page).toHaveURL(/\/check-email\?next=/);
  await expect(page.getByTestId("wizard-verify-next")).toHaveText("Then sign in and we'll take you straight to vending locations.");

  await expectSignupRecords(request);
  await verifyAndSignIn(page, request);

  // A specific destination skips the optional welcome step.
  await expect(page).toHaveURL(/\/browse-requests\?state=TX&utm_source=newsletter&rep=Jane(%20|\+)Rep$/);
});

test("an existing member signs in from the prompt and lands on the listing they chose", async ({ page, request, blockedRequests: _blocked }) => {
  const leadsBefore = (await mockState(request, "sales_leads")).length;
  await page.goto("/machines-for-sale/81000000-0000-4000-8000-000000000009");
  await page.getByTestId("wizard-signin").click();
  await expect(page).toHaveURL(/\/login\?redirect=%2Fmachines-for-sale%2F81000000-0000-4000-8000-000000000009$/);
  await expect(page.getByRole("heading", { name: "Welcome Back" })).toBeVisible();
  await page.getByPlaceholder("you@example.com").fill(email("operator"));
  await page.getByPlaceholder("Enter your password").fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await expect(page).toHaveURL(/\/machines-for-sale\/81000000-0000-4000-8000-000000000009$/);
  expect((await mockState(request, "sales_leads")).length, "signing in creates no lead").toBe(leadsBefore);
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

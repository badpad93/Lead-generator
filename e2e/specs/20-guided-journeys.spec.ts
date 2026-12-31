import { test, expect, signIn, tokenFor, email, id, mockState, MOCK } from "../support";
import type { APIRequestContext, Page } from "@playwright/test";

// S4-01C: goal selection, personalized journeys, the next action, goal
// management and the CRM "Customer Goals" panel. Synthetic personas only;
// goals never grant access and nothing here contacts anyone.

const DESKTOP = { width: 1440, height: 900 };
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1440];

type Prefs = { user_id: string; active_goals: string[]; primary_goal: string | null; acknowledged: Record<string, string>; skipped: Record<string, string[]>; version: number };
type AuthUser = { id: string; user_metadata: Record<string, unknown> };
type Lead = { id: string; email?: string; notes: string | null; status: string; assigned_to: string };

const journey = (page: Page, goal: string) => page.locator(`[data-testid="journey"][data-goal="${goal}"]`);

async function prefsOf(request: APIRequestContext, key: Parameters<typeof id>[0]) {
  return (await mockState<Prefs>(request, "customer_journey_preferences")).find((p) => p.user_id === id(key));
}

async function setGoals(request: APIRequestContext, key: Parameters<typeof id>[0], goals: string[], primary: string | null = null) {
  const res = await request.post("/api/account/journey", {
    data: { type: "set_goals", goals, primary }, headers: { Authorization: `Bearer ${await tokenFor(request, key)}` },
  });
  expect(res.status()).toBe(200);
}

async function setMetadata(request: APIRequestContext, key: Parameters<typeof id>[0], meta: Record<string, unknown>) {
  await request.put(`${MOCK}/auth/v1/admin/users/${id(key)}`, { data: { user_metadata: meta } });
}

test.describe("goal selection and personalized dashboards", () => {
  test.use({ viewport: DESKTOP });

  test("1. a new account without intent chooses goals from the empty state", async ({ page, request, blockedRequests: _blocked }) => {
    await signIn(page, "newOperator");
    const empty = page.getByTestId("goals-empty");
    await expect(empty).toContainText("Let's personalize your experience.");
    await expect(page.getByTestId("next-step")).toContainText("Your Next Step");
    await expect(page.getByTestId("next-step-reason")).not.toBeEmpty();
    await empty.getByRole("link", { name: "Choose My Goals" }).click();
    await expect(page).toHaveURL(/\/dashboard\/goals$/);
    await page.locator('[data-goal="start_business"]').click();
    await expect(page.getByTestId("primary-goal-auto")).toContainText("Start a Vending Business");
    await page.getByRole("button", { name: "Save my goals" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(journey(page, "start_business")).toHaveAttribute("data-primary", "true");
    await expect(journey(page, "start_business").getByTestId("journey-count")).toContainText("of");
    const prefs = await prefsOf(request, "newOperator");
    expect(prefs).toMatchObject({ active_goals: ["start_business"], primary_goal: "start_business" });
  });

  test("the goal screen shows the ten goals with the approved copy", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "newOperator", "/welcome");
    const screen = page.getByTestId("goal-selection");
    await expect(screen.getByRole("heading", { name: "What brings you to Vending Connector?" })).toBeVisible();
    await expect(screen).toContainText("Tell us what you'd like to accomplish, and we'll personalize your experience to help you get there.");
    await expect(screen).toContainText("Select all that apply. You can update your goals at any time.");
    await expect(screen.locator("[data-goal]")).toHaveCount(10);
    await expect(screen.locator('[data-goal="obtain_financing"]')).toContainText("I need financing.");
    await expect(screen.locator('[data-goal="obtain_financing"]')).toContainText("Explore available financing options and begin your application.");
    await expect(screen.getByRole("button", { name: "Personalize My Dashboard" })).toBeVisible();
    await expect(screen.getByRole("button", { name: "Skip for Now" })).toBeVisible();
  });

  test("2. a direct financing signup is guided to the application", async ({ page, request, blockedRequests: _blocked }) => {
    await setMetadata(request, "newOperator", { signup_intent: "financing", signup_next: "/financing" });
    await signIn(page, "newOperator");
    await expect(page.getByTestId("goals-suggested")).toBeVisible();
    await expect(journey(page, "obtain_financing")).toHaveAttribute("data-primary", "true");
    const next = page.getByTestId("next-step");
    await expect(next).toHaveAttribute("data-kind", "journey");
    // S4-01E: every standard account has its contact details from registration,
    // so the profile step is already done and the journey starts on financing.
    await expect(journey(page, "obtain_financing").locator('[data-step="profile"]')).toHaveAttribute("data-state", "completed");
    await expect(next).toContainText("Review financing information");
    await expect(page.getByTestId("next-step-reason")).toContainText("Obtain Financing");
    const apply = journey(page, "obtain_financing").locator('[data-step="apply"]');
    await expect(apply).toHaveAttribute("data-state", "not_started");
    await expect(apply.getByRole("link", { name: "Start my application" })).toHaveAttribute("href", "/financing");
    // No financing answers or amounts appear on the dashboard.
    await expect(page.getByTestId("personal-home")).not.toContainText(/income|credit score|citizenship/i);
  });

  test("3. an equipment buyer sees equipment steps and live equipment", async ({ page, request, blockedRequests: _blocked }) => {
    await setGoals(request, "newOperator", ["purchase_equipment"]);
    await signIn(page, "newOperator");
    const j = journey(page, "purchase_equipment");
    await expect(j).toHaveAttribute("data-primary", "true");
    await expect(j.locator('[data-step="purchase"]')).toHaveAttribute("data-state", "not_started");
    const opportunities = page.getByTestId("opportunities");
    await expect(opportunities).not.toHaveAttribute("data-empty", "true");
    await expect(opportunities.locator('a[href^="/machines-for-sale/"], a[href^="/smart-coolers"]').first()).toBeVisible();
  });

  test("4 + 11. an existing operator's journeys come from real records, with what needs attention first", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    await expect(page.getByTestId("goals-suggested")).toBeVisible();
    await expect(journey(page, "grow_business")).toBeVisible();
    const financing = journey(page, "obtain_financing");
    await expect(financing).toBeVisible();
    // The approved application completes its steps without anyone marking them.
    await financing.getByRole("button").first().click();
    await expect(financing.locator('[data-step="apply"]')).toHaveAttribute("data-state", "completed");
    await expect(financing.locator('[data-step="decision"]')).toHaveAttribute("data-state", "completed");
    await expect(page.getByTestId("next-step")).toHaveAttribute("data-kind", "action_required");
    // S4-01D: the next step isn't repeated under "Continue where you left off".
    await expect(page.getByTestId("next-step")).toContainText("Smart cooler installation");
    await expect(page.getByTestId("continue").filter({ hasText: "Smart cooler installation" })).toHaveCount(0);
    await expect(page.getByTestId("home-established-operator")).toBeVisible();
  });

  test("5. a business is guided to request vending service", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "business");
    const j = journey(page, "get_vending_services");
    await expect(j).toHaveAttribute("data-primary", "true");
    await expect(page.getByTestId("next-step")).toContainText(/request/i);
    // No marketplace inventory is pushed at a business looking for service.
    await expect(page.getByTestId("opportunities")).toHaveCount(0);
    await expect(page.getByTestId("home-business")).toBeVisible();
  });

  test("6. a pending locator's tools stay locked until approval", async ({ page, request, blockedRequests: _blocked }) => {
    await signIn(page, "pendingLocator");
    const j = journey(page, "become_locator");
    await expect(j).toHaveAttribute("data-primary", "true");
    await expect(j.locator('[data-step="tools"]')).toHaveAttribute("data-state", "unavailable");
    await expect(j.locator('[data-step="tools"]')).toContainText("Unlocks after approval");
    await setGoals(request, "pendingLocator", ["become_locator", "become_supplier"]);
    const profile = (await mockState<{ id: string; role: string; locator_status: string }>(request, "profiles")).find((p) => p.id === id("pendingLocator"));
    expect(profile).toMatchObject({ role: "locator", locator_status: "pending_approval" });
  });

  test("7. several goals with a chosen primary, managed and reordered", async ({ page, request, blockedRequests: _blocked }) => {
    await signIn(page, "newOperator", "/welcome?next=%2Fdashboard");
    for (const g of ["start_business", "obtain_financing", "become_locator"]) await page.locator(`[data-goal="${g}"]`).click();
    await page.getByTestId("primary-goal").getByLabel("Obtain Financing").check();
    await page.getByRole("button", { name: "Personalize My Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const cards = page.getByTestId("journey");
    await expect(cards).toHaveCount(3);
    await expect(cards.first()).toHaveAttribute("data-goal", "obtain_financing");
    await expect(page.locator('[data-testid="journey"] [aria-expanded="true"]')).toHaveCount(1);
    expect(await prefsOf(request, "newOperator")).toMatchObject({ primary_goal: "obtain_financing" });

    await page.goto("/dashboard/goals");
    await page.getByTestId("primary-goal").getByLabel("No preference").check();
    await page.getByRole("button", { name: "Move Become a Locator up" }).click();
    await page.locator('[data-goal="start_business"]').first().click();
    await page.getByRole("button", { name: "Save my goals" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(cards).toHaveCount(2);
    expect(await prefsOf(request, "newOperator")).toMatchObject({ active_goals: ["become_locator", "obtain_financing"], primary_goal: null });
    // A removed goal keeps its progress and can be added back.
    await page.goto("/dashboard/goals");
    await expect(page.locator('[data-goal="start_business"]').first()).toContainText("Removed earlier");
  });

  test("8. skip for now, then personalize later and skip or restore an optional step", async ({ page, request, blockedRequests: _blocked }) => {
    await signIn(page, "newOperator", "/welcome?next=%2Fbrowse-requests");
    await page.getByRole("button", { name: "Skip for Now" }).click();
    await expect(page).toHaveURL(/\/browse-requests/);
    const user = (await mockState<AuthUser>(request, "auth_users")).find((u) => u.id === id("newOperator"));
    expect(user?.user_metadata.onboarding_skipped_at).toBeTruthy();

    await page.goto("/dashboard");
    await expect(page.getByTestId("goals-empty")).toBeVisible();
    await setGoals(request, "newOperator", ["start_business"]);
    await page.reload();
    const j = journey(page, "start_business");
    const before = await j.getByTestId("journey-count").innerText();
    const optional = j.locator('[data-step="location_help"]');
    await optional.getByRole("button", { name: "Skip" }).click();
    await expect(optional).toHaveAttribute("data-state", "skipped");
    await expect(j.getByTestId("journey-count")).not.toHaveText(before);
    await optional.getByRole("button", { name: "Restore step" }).click();
    await expect(optional).not.toHaveAttribute("data-state", "skipped");
    await expect(j.getByTestId("journey-count")).toHaveText(before);
    // Only informational steps can be marked done by the customer.
    const learn = j.locator('[data-step="learn"]');
    await learn.getByRole("button", { name: "Mark as done" }).click();
    await expect(learn).toHaveAttribute("data-state", "completed");
    await expect(j.locator('[data-step="select_equipment"]').getByRole("button", { name: "Mark as done" })).toHaveCount(0);
    expect((await prefsOf(request, "newOperator"))?.acknowledged).toHaveProperty("learned_how_it_works");

    await page.getByRole("button", { name: "Hide checklist" }).click();
    await expect(page.getByTestId("journey")).toHaveCount(0);
    await page.getByRole("button", { name: "Show checklist" }).click();
    await expect(page.getByTestId("journey")).toHaveCount(1);
  });

  test("9. goals and progress follow the customer to another device", async ({ page, browser, request, blockedRequests: _blocked }) => {
    await signIn(page, "newOperator");
    await setGoals(request, "newOperator", ["sell_equipment", "purchase_equipment"], "sell_equipment");
    await page.reload();
    await journey(page, "sell_equipment").locator('[data-step="requirements"]').getByRole("button", { name: "Mark as done" }).click();
    await expect(journey(page, "sell_equipment").locator('[data-step="requirements"]')).toHaveAttribute("data-state", "completed");

    const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const phone = await other.newPage();
    await signIn(phone, "newOperator");
    await expect(phone.getByTestId("journey").first()).toHaveAttribute("data-goal", "sell_equipment");
    await expect(journey(phone, "sell_equipment").locator('[data-step="requirements"]')).toHaveAttribute("data-state", "completed");
    await other.close();
  });

  test("10. goals without marketplace inventory show no carousel at all", async ({ page, request, blockedRequests: _blocked }) => {
    await setGoals(request, "newOperator", ["sell_equipment", "become_supplier"]);
    await signIn(page, "newOperator");
    await expect(page.getByTestId("journey")).toHaveCount(2);
    await expect(page.getByTestId("opportunities")).toHaveCount(0);
    await expect(page.getByTestId("personal-home").locator('[aria-roledescription="carousel"]')).toHaveCount(0);
  });

  test("a finished checklist says so", async ({ page, request, blockedRequests: _blocked }) => {
    await setGoals(request, "operator", ["obtain_financing"]);
    await signIn(page, "operator");
    const j = journey(page, "obtain_financing");
    // The approved application leaves only the information step to acknowledge.
    for (const step of ["review_info", "equipment"]) {
      const row = j.locator(`[data-step="${step}"]`);
      if ((await row.getAttribute("data-state")) !== "completed") await row.getByRole("button", { name: /Mark as done|Skip/ }).first().click();
    }
    await expect(j).toHaveAttribute("data-status", "completed");
    await expect(j.getByTestId("journey-complete")).toHaveText("You've completed your getting-started checklist.");
  });

  test("goal APIs refuse other accounts' data and unknown actions", async ({ request, blockedRequests: _blocked }) => {
    const token = await tokenFor(request, "newOperator");
    const headers = { Authorization: `Bearer ${token}` };
    expect((await request.post("/api/account/journey", { data: { type: "grant_role", role: "admin" }, headers })).status()).toBe(400);
    expect((await request.post("/api/account/journey", { data: { type: "set_goals", goals: ["nope"], primary: null }, headers })).status()).toBe(400);
    const state = await (await request.get("/api/account/journey", { headers })).json();
    expect(state.goals.active).toEqual([]);
    expect(JSON.stringify(state)).not.toContain(email("operator"));
  });
});

test.describe("CRM customer goals", () => {
  test.use({ viewport: DESKTOP });
  const LEAD = "10000000-0000-4000-8000-0000000000c1";

  async function seedLead(request: APIRequestContext, assignedTo: string) {
    await request.post(`${MOCK}/rest/v1/sales_leads`, {
      data: { id: LEAD, business_name: "Synthetic Goals Prospect", email: email("operator"), owner_id: assignedTo, assigned_to: assignedTo, status: "new", notes: "Synthetic note", created_at: "2026-12-04T00:00:00.000Z" },
    });
  }

  test("12. the assigned rep sees the customer's goals and progress, read-only", async ({ page, request, blockedRequests: _blocked }) => {
    await seedLead(request, id("salesRep"));
    await setGoals(request, "operator", ["grow_business", "obtain_financing"], "grow_business");
    const before = (await mockState<Lead>(request, "sales_leads")).find((l) => l.id === LEAD);

    await signIn(page, "salesRep", "/sales/leads");
    await page.locator("#follow-ups").getByRole("button", { name: /^Not yet contacted/ }).click();
    await page.locator("#follow-ups").getByRole("button", { name: "Synthetic Goals Prospect", exact: true }).click();
    const panel = page.getByTestId("lead-customer-goals");
    await expect(panel.getByRole("heading", { name: "Customer Goals" })).toBeVisible();
    await expect(panel).toContainText("Grow an Existing Vending Business");
    await expect(panel).toContainText("Obtain Financing");
    await expect(panel.locator('[data-testid="crm-journey"]').first()).toHaveAttribute("data-goal", "grow_business");
    await expect(panel.getByTestId("crm-journey-count").first()).toContainText(/\d+ of \d+ applicable steps · \d+%/);
    await expect(panel).not.toContainText(/income|credit score|citizenship|bankrupt/i);

    // Read-only: the lead is not qualified, reassigned or annotated.
    const after = (await mockState<Lead>(request, "sales_leads")).find((l) => l.id === LEAD);
    expect(after).toMatchObject({ status: before?.status, assigned_to: before?.assigned_to, notes: before?.notes });
  });

  test("the same numbers as the customer's dashboard", async ({ page, request, blockedRequests: _blocked }) => {
    await seedLead(request, id("salesRep"));
    await setGoals(request, "operator", ["obtain_financing"]);
    const crm = await (await request.get(`/api/sales/leads/${LEAD}/customer-goals`, { headers: { Authorization: `Bearer ${await tokenFor(request, "salesRep")}` } })).json();
    await signIn(page, "operator");
    const count = await journey(page, "obtain_financing").getByTestId("journey-count").innerText();
    expect(count).toContain(`${crm.journeys[0].completed} of ${crm.journeys[0].applicable} steps complete`);
  });

  test("another rep cannot read a lead's customer goals", async ({ request, blockedRequests: _blocked }) => {
    await seedLead(request, id("salesLeader"));
    const url = `/api/sales/leads/${LEAD}/customer-goals`;
    expect((await request.get(url, { headers: { Authorization: `Bearer ${await tokenFor(request, "salesRep")}` } })).status()).toBe(403);
    expect((await request.get(url, { headers: { Authorization: `Bearer ${await tokenFor(request, "operator")}` } })).status()).toBe(403);
    expect((await request.get(url)).status()).toBe(403);
    expect((await request.get(url, { headers: { Authorization: `Bearer ${await tokenFor(request, "salesLeader")}` } })).status()).toBe(200);
  });
});

test.describe("responsive goal screens", () => {
  for (const width of WIDTHS) {
    test(`fit at ${width}px with no horizontal scroll`, async ({ page, request, blockedRequests: _blocked }) => {
      await page.setViewportSize({ width, height: 900 });
      await setGoals(request, "operator", ["grow_business", "obtain_financing"], "grow_business");
      await signIn(page, "operator");
      await expect(page.getByTestId("next-step")).toBeVisible();
      for (const path of ["/dashboard", "/welcome", "/dashboard/goals"]) {
        if (path !== "/dashboard") await page.goto(path);
        await expect(page.locator("main, body").first()).toBeVisible();
        await page.waitForLoadState("networkidle").catch(() => undefined);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${path} overflows at ${width}px`).toBeLessThanOrEqual(0);
      }
      // Goal cards are reachable and operable from the keyboard.
      const card = page.locator('[data-goal="coffee_services"]').first();
      await card.focus();
      await page.keyboard.press("Enter");
      await expect(card).toHaveAttribute("aria-pressed", "true");
    });
  }
});

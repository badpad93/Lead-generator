import { test, expect, signIn, tokenFor, id, mockState } from "../support";
import type { APIRequestContext, Page } from "@playwright/test";

// S4-01D: cohesive customer journeys. Homepage quick paths, navigation,
// sign-up reload recovery, "where you are today" answers, the dashboard
// command center, related services, empty marketplace states and
// submission confirmations. Synthetic personas only; nothing contacts anyone.

const DESKTOP = { width: 1440, height: 900 };
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1440];

type Prefs = { user_id: string; active_goals: string[]; acknowledged: Record<string, string> };
type AuthUser = { id: string; app_metadata: Record<string, unknown>; user_metadata: Record<string, unknown> };
type Persona = Parameters<typeof id>[0];

const journey = (page: Page, goal: string) => page.locator(`[data-testid="journey"][data-goal="${goal}"]`);

async function prefsOf(request: APIRequestContext, key: Persona) {
  return (await mockState<Prefs>(request, "customer_journey_preferences")).find((p) => p.user_id === id(key));
}

async function act(request: APIRequestContext, key: Persona, data: Record<string, unknown>) {
  const res = await request.post("/api/account/journey", { data, headers: { Authorization: `Bearer ${await tokenFor(request, key)}` } });
  expect(res.status(), await res.text()).toBe(200);
}

const setGoals = (request: APIRequestContext, key: Persona, goals: string[]) => act(request, key, { type: "set_goals", goals, primary: null });

async function noHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

test.describe("homepage and navigation", () => {
  test("every journey is one tap away above the fold, on phones and desktops", async ({ page, blockedRequests: _blocked }) => {
    for (const viewport of [{ width: 390, height: 844 }, DESKTOP]) {
      await page.setViewportSize(viewport);
      await page.goto("/");
      const bar = page.getByTestId("home-quick-paths");
      await expect(bar.getByRole("link")).toHaveCount(8);
      for (const link of await bar.getByRole("link").all()) {
        const box = await link.boundingBox();
        expect(box && box.y + box.height <= viewport.height, `${await link.innerText()} above the fold at ${viewport.width}`).toBe(true);
      }
      // The approved hero and terms are still there.
      await expect(page.getByTestId("home-offer-terms")).toBeVisible();
      expect(await noHorizontalOverflow(page)).toBe(true);
    }
  });

  test("quick paths open public pages directly and keep the destination through sign-up", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/");
    const bar = page.getByTestId("home-quick-paths");
    await bar.locator('[data-path="financing"]').click();
    await expect(page).toHaveURL("/services/financing");
    await page.goto("/");
    await bar.locator('[data-path="sell"]').click();
    await expect(page).toHaveURL(/\/signup\?intent=[a-z-]+&next=%2Fvending-trader%2Fsell$/);
    await expect(page.getByTestId("onboarding-wizard")).toBeVisible();
  });

  test("the guest menus offer new and used equipment, selling and routes, with no dead ends", async ({ page, blockedRequests: _blocked }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/how-it-works");
    const nav = page.getByTestId("primary-nav");
    await nav.getByRole("button", { name: "Marketplace" }).click();
    await expect(nav.getByRole("link", { name: /^Routes for Sale/ })).toHaveAttribute("href", "/routes-for-sale");
    await nav.getByRole("button", { name: "Equipment" }).click();
    await expect(nav.getByRole("link", { name: /^Vending Trader/ })).toHaveAttribute("href", "/vending-trader");
    await expect(nav.getByRole("link", { name: /^Sell Your Machine/ })).toHaveAttribute("href", "/vending-trader/sell");
    await nav.getByRole("link", { name: /^Shop New Machines/ }).click();
    // New listings preview publicly instead of a sign-up wall.
    await expect(page).toHaveURL("/explore#machines");
    await expect(page.getByTestId("explore-machines")).toBeVisible();
  });
});

test.describe("sign-up reload recovery", () => {
  test("a reload explains the fresh form and keeps no password or contact details", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/signup?intent=financing&next=%2Ffinancing");
    // S4-01E: details typed on Step 1 stay in the page until Continue saves them on the server.
    await page.getByLabel("First Name").fill("Synthetic");
    await page.getByLabel("Phone Number").fill("512-555-0177");
    await expect(page.getByTestId("signup-restart-notice")).toHaveCount(0);
    page.once("dialog", (d) => d.accept());
    await page.reload();
    const notice = page.getByTestId("signup-restart-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("we don't keep your password or contact details");
    await expect(notice).toContainText("We'll still take you where you were headed");
    await expect(page.getByLabel("First Name")).toHaveValue("");
    await expect(page.getByLabel("Phone Number")).toHaveValue("");
    await expect(page).toHaveURL(/next=%2Ffinancing/);
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }) + document.cookie);
    expect(stored).not.toContain("555-0177");
    expect(stored).not.toContain("Synthetic");
    await notice.getByRole("button", { name: "Dismiss" }).click();
    await expect(notice).toHaveCount(0);
  });

  test("a first visit shows no restart notice", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/signup");
    await page.reload();
    await expect(page.getByTestId("onboarding-wizard")).toBeVisible();
    await expect(page.getByTestId("signup-restart-notice")).toHaveCount(0);
  });
});

test.describe("where you are today", () => {
  test.use({ viewport: DESKTOP });

  test("an operator who already has equipment and a location skips the beginner steps, and nothing is verified or granted", async ({ page, request, blockedRequests: _blocked }) => {
    await setGoals(request, "newOperator", ["start_business"]);
    const before = (await mockState<AuthUser>(request, "auth_users")).find((u) => u.id === id("newOperator"));
    await signIn(page, "newOperator");
    const card = page.getByTestId("experience-card");
    await expect(card).toContainText("Already in the vending business?");
    await card.getByRole("button", { name: "Tell us" }).click();
    for (const fact of ["operating_business", "owns_equipment", "has_location", "financing_not_needed"]) await card.locator(`input[data-fact="${fact}"]`).check();
    await expect(card.getByTestId("experience-disclosure")).toContainText("hasn't verified");
    await card.getByRole("button", { name: "Save" }).click();

    const j = journey(page, "start_business");
    for (const step of ["learn", "select_equipment", "location_help", "financing"]) {
      await expect(j.locator(`[data-step="${step}"]`), step).toHaveAttribute("data-not-needed", "true");
    }
    // A purchase is never marked as completed by a statement.
    await expect(j.locator('[data-step="select_equipment"]')).toHaveAttribute("data-state", "skipped");
    await expect(card).toContainText("Self-reported");
    await expect(page.getByTestId("grow-hint")).toBeVisible();
    await expect(page.getByTestId("related-services").locator('[data-related="financing"]')).toHaveCount(0);

    const prefs = await prefsOf(request, "newOperator");
    expect(Object.keys(prefs?.acknowledged ?? {}).sort()).toEqual(["financing_not_needed", "has_location", "operating_business", "owns_equipment"]);
    const after = (await mockState<AuthUser>(request, "auth_users")).find((u) => u.id === id("newOperator"));
    expect(after?.app_metadata, "no roles or approvals").toEqual(before?.app_metadata);
    expect((await mockState(request, "machine_listings")).filter((m) => (m as { created_by?: string }).created_by === id("newOperator"))).toHaveLength(0);

    // Answers can be changed, and the steps come back.
    await card.getByRole("button", { name: "Change" }).click();
    await card.locator('input[data-fact="owns_equipment"]').uncheck();
    await card.getByRole("button", { name: "Save" }).click();
    await expect(j.locator('[data-step="select_equipment"]')).toHaveAttribute("data-state", "not_started");
  });

  test("the goal screen asks only when it matters and saves the answers with the goals", async ({ page, request, blockedRequests: _blocked }) => {
    await signIn(page, "newOperator", "/welcome");
    const facts = page.getByTestId("experience-facts");
    const screen = page.getByTestId("goal-selection");
    await screen.locator('[data-goal="get_vending_services"]').click();
    await expect(facts).toHaveCount(0);
    await screen.locator('[data-goal="purchase_equipment"]').click();
    await expect(facts).toBeVisible();
    await facts.locator('input[data-fact="has_location"]').check();
    await screen.getByRole("button", { name: "Personalize My Dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect.poll(async () => Object.keys((await prefsOf(request, "newOperator"))?.acknowledged ?? {})).toEqual(["has_location"]);
    await expect(page.getByTestId("related-services").locator('[data-related="location_help"]')).toHaveCount(0);
  });

  test("goals that don't involve equipment or locations are not asked", async ({ page, request, blockedRequests: _blocked }) => {
    await setGoals(request, "coffeeCustomer", ["coffee_services"]);
    await signIn(page, "coffeeCustomer");
    await expect(journey(page, "coffee_services")).toBeVisible();
    await expect(page.getByTestId("experience-card")).toHaveCount(0);
  });
});

test.describe("dashboard command center", () => {
  test.use({ viewport: DESKTOP });

  test("the existing operator sees one next step, no repeats, no empty counters and no settled offers", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    const next = page.getByTestId("next-step");
    await expect(next).toHaveAttribute("data-kind", "action_required");
    await expect(next.getByRole("link")).toHaveText(/See what's needed|Review payment/);
    await expect(page.getByTestId("continue").filter({ hasText: "Smart cooler installation" })).toHaveCount(0);
    // Zero counters are hidden; only the equipment card (the catalog link) may show 0.
    for (const card of await page.getByTestId("home-stats").getByRole("link").all()) {
      if ((await card.locator("p.text-2xl").innerText()) === "0") await expect(card).toContainText("Browse equipment");
    }
    await expect(page.getByTestId("personal-home")).not.toContainText("You've saved 0");
    // Financing is already approved: it isn't offered again.
    await expect(page.getByTestId("explore-more").locator('[data-goal="obtain_financing"]')).toHaveCount(0);
    await expect(page.getByTestId("explore-more").locator('[data-related="financing"]')).toHaveCount(0);
  });

  const PAIRINGS: Array<[Persona, string, string[]]> = [
    ["newOperator", "purchase_equipment", ["financing", "vending_trader", "location_help"]],
    ["business", "get_vending_services", ["smart_coolers", "workplace_coffee", "operators"]],
    ["newOperator", "explore_platform", ["equipment", "financing", "locations"]],
  ];
  for (const [persona, goal, related] of PAIRINGS) {
    test(`${goal}: related services pair with the goal`, async ({ page, request, blockedRequests: _blocked }) => {
      await setGoals(request, persona, [goal]);
      await signIn(page, persona);
      const box = page.getByTestId("related-services");
      await expect(box.locator("[data-related]")).toHaveCount(related.length);
      for (const r of related) await expect(box.locator(`[data-related="${r}"]`)).toBeVisible();
    });
  }

  test("journeys with nothing relevant to pair show no related services", async ({ page, request, blockedRequests: _blocked }) => {
    await setGoals(request, "pendingLocator", ["become_locator"]);
    await signIn(page, "pendingLocator");
    await expect(journey(page, "become_locator")).toBeVisible();
    await expect(page.getByTestId("related-services")).toHaveCount(0);
    await expect(page.getByTestId("experience-card")).toHaveCount(0);
  });

  test("a step row has at most one link and quiet controls", async ({ page, request, blockedRequests: _blocked }) => {
    await setGoals(request, "newOperator", ["start_business"]);
    await signIn(page, "newOperator");
    const j = journey(page, "start_business");
    // No visible "Not started" chips (screen readers still hear each state).
    await expect(j.getByText("Not started", { exact: true })).toHaveCount(0);
    await expect(j.locator(".sr-only", { hasText: "Not started" }).first()).toBeAttached();
    await expect(j.locator('[data-up-next="true"]')).toHaveCount(1);
  });

  for (const width of WIDTHS) {
    test(`the dashboard fits a ${width}px screen`, async ({ page, request, blockedRequests: _blocked }) => {
      await setGoals(request, "newOperator", ["start_business", "obtain_financing"]);
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, "newOperator");
      await expect(page.getByTestId("experience-card")).toBeVisible();
      expect(await noHorizontalOverflow(page)).toBe(true);
    });
  }
});

test.describe("marketplace empty states", () => {
  test.use({ viewport: DESKTOP });

  test("no matching locations offers location help and other opportunities", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator", "/browse-requests");
    await expect(page.getByRole("link", { name: "View Details" }).first()).toBeVisible();
    await page.getByPlaceholder(/Search/).first().fill("zzzz-no-such-place");
    const empty = page.getByTestId("locations-empty");
    await expect(empty).toContainText("Explore other opportunities or request assistance finding a location for your vending equipment.");
    await expect(empty.getByRole("link", { name: "Request location help" })).toHaveAttribute("href", "/request-location");
    await expect(empty.getByRole("link", { name: "Browse routes for sale" })).toHaveAttribute("href", "/routes-for-sale");
    await expect(empty).toContainText("No locations match your filters");
    await empty.getByRole("button", { name: "Clear all filters" }).click();
    await expect(empty).toHaveCount(0);
  });

  test("the location marketplace loads its listings", async ({ page, blockedRequests: _blocked }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await signIn(page, "operator", "/browse-requests");
    await expect(page.getByTestId("locations-empty")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("no matching routes offers locations and assistance", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator", "/routes-for-sale");
    await expect(page.locator('a[href^="/routes-for-sale/"]').first()).toBeVisible();
    await page.getByPlaceholder(/Search/).first().fill("zzzz-no-such-route");
    const empty = page.getByTestId("routes-empty");
    await expect(empty).toContainText("No routes match your search");
    await expect(empty.getByRole("link", { name: "Browse open locations" })).toHaveAttribute("href", "/browse-requests");
    await empty.getByRole("button", { name: "Clear search" }).click();
    await expect(empty).toHaveCount(0);
  });
});

test.describe("submission confirmations", () => {
  test.use({ viewport: DESKTOP });

  test("a location request confirms what was sent and what happens next, stays put, and never re-submits", async ({ page, request, blockedRequests: _blocked }) => {
    await signIn(page, "operator", "/request-location");
    await page.getByLabel("Business Name").fill("Synthetic Snacks LLC");
    await page.getByLabel("Contact Name").fill("Synthetic Owner");
    await page.getByLabel("Phone Number").fill("512-555-0142");
    await page.getByLabel("Email").fill("e2e+operator@example.test");
    await page.getByLabel("Full Address").fill("1 Synthetic Way, Austin, TX 78701");
    await page.getByLabel("State").selectOption("TX");
    await page.getByPlaceholder("ZIP code 1").fill("78701");
    await page.getByLabel("Number of Machines Needed").fill("2");
    await page.getByLabel("Machine Type").selectOption("Combo");
    const before = (await mockState(request, "sales_leads")).length;
    await page.locator('form button[type="submit"]').click();

    const done = page.getByTestId("location-request-confirmation");
    await expect(done).toBeVisible();
    await expect(done.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(done).toContainText("Synthetic Snacks LLC");
    await expect(done.getByTestId("confirmation-next").locator("li")).toHaveCount(3);
    await expect(done.getByRole("link", { name: "Back to my dashboard" })).toHaveAttribute("href", "/dashboard");
    await expect(done.getByRole("link", { name: /Call \(888\) 851-1462/ })).toHaveAttribute("href", /^tel:/);
    // Never claims approval, placement or financing.
    await expect(done).not.toContainText(/approved|guarantee|placed|within \d+ (hours|days)/i);
    const after = (await mockState(request, "sales_leads")).length;
    expect(after).toBe(before + 1);

    // No more automatic move away after five seconds.
    await page.waitForTimeout(6000);
    await expect(page).toHaveURL("/request-location");
    // A reload shows the form again; nothing is sent twice.
    await page.reload();
    await expect(page.getByLabel("Business Name")).toBeVisible();
    expect((await mockState(request, "sales_leads")).length).toBe(after);
  });
});

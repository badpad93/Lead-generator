import { test, expect, signIn, tokenFor, mockState, outbox, registerWithEmail, MOCK, id } from "../support";
import type { APIRequestContext, Page } from "@playwright/test";
import { NOT_USED, TRADER_SECRETS, USED, traderId, traderListing, type TraderRow } from "../fixtures/trader.mjs";

// S4-02A Vending Trader: the pre-owned equipment marketplace. Synthetic
// inventory only; the seed has none, which is the launch state.

const COMBO = traderId(3);
const NEW_MACHINE = traderId(54);
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1440];
const SECRETS = Object.values(TRADER_SECRETS);

const auth = async (request: APIRequestContext, key: Parameters<typeof tokenFor>[1]) => ({ Authorization: `Bearer ${await tokenFor(request, key)}` });

/** Adds listings, then saves one through the admin API so cached public figures refresh (as an approval does). */
async function stock(request: APIRequestContext, rows: TraderRow[]) {
  if (rows.length) await request.post(`${MOCK}/rest/v1/machine_listings`, { data: rows });
  const [any] = await mockState<{ id: string; title: string }>(request, "machine_listings");
  const res = await request.patch(`/api/admin/machine-listings/${any.id}`, { headers: await auth(request, "admin"), data: { title: any.title } });
  expect(res.status()).toBe(200);
}

const cards = (page: Page) => page.getByTestId("trader-results").getByTestId("trader-card");
const count = (page: Page) => page.getByTestId("result-count");
const titles = (page: Page) => cards(page).locator("h3").allInnerTexts();
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("the public landing page", () => {
  test("before any used machine is listed it says so, and never fills in with new equipment", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, [NOT_USED[4], NOT_USED[5]]);
    await page.goto("/vending-trader");
    await expect(page).toHaveTitle("Buy & Sell Used Vending Machines | Vending Trader");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Buy. Sell. Keep Vending.");
    await expect(page.getByTestId("trader-hero")).toContainText("Powered by Vending Connector");
    const available = page.getByTestId("trader-available");
    await expect(available.getByTestId("trader-empty")).toContainText("Have a vending machine to sell?");
    await expect(available.getByTestId("preview-used-machine")).toHaveCount(0);
    await expect(page.getByTestId("trader-categories")).not.toContainText("available");
    await expect(page.locator("body")).not.toContainText("HIDDEN");
  });

  test("previews approved machines with real counts and no private details", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, [...USED, ...NOT_USED]);
    const html = await (await request.get("/vending-trader")).text();
    for (const secret of [...SECRETS, "HIDDEN", "3,200", "Used in one office"]) expect(html, secret).not.toContain(secret);
    await page.goto("/vending-trader");
    await expect(page.getByTestId("preview-used-machine")).toHaveCount(6);
    await expect(page.getByTestId("trader-category-snack")).toContainText("5 available");
    await expect(page.getByTestId("trader-category-other")).toContainText("2 available");
    await expect(page.getByTestId("trader-category-beverage")).toHaveAttribute("href", "/vending-trader/browse?category=beverage");
    await expect(page.getByTestId("trader-new-equipment").getByRole("link", { name: "Shop New Machines" })).toHaveAttribute("href", "/explore#machines");
    // Only what works today is offered.
    await expect(page.locator("main")).not.toContainText(/commission|\$149|payout|escrow|guarantee|certified|verified seller/i);
  });

  test("new and used machines are in separate previews", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, [USED[2], NOT_USED[4]]);
    await page.goto("/explore");
    await expect(page.getByTestId("explore-machines").locator(`a[href="/machines-for-sale/${NEW_MACHINE}"]`)).toBeVisible();
    await expect(page.getByTestId("explore-machines").locator(`a[href*="${COMBO}"]`)).toHaveCount(0);
    const used = page.getByTestId("explore-vending-trader");
    await expect(used).toContainText("1 used machine listed");
    await expect(used.locator(`a[href="/vending-trader/${COMBO}"]`)).toBeVisible();
    await expect(used.locator(`a[href*="${NEW_MACHINE}"]`)).toHaveCount(0);
  });
});

test.describe("accounts", () => {
  const GATED = ["/vending-trader/browse?category=snack&state=TX", `/vending-trader/${COMBO}`, "/vending-trader/sell"];

  test("browsing, details and selling need an account and keep the destination", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, USED);
    for (const path of GATED) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/signup\?/);
      expect(new URL(page.url()).searchParams.get("next"), path).toBe(path);
      await expect(page.locator("body")).not.toContainText("AMS 39");
    }
    for (const path of ["", `/${COMBO}`]) {
      const res = await request.get(`/api/machine-listings${path}`);
      expect(await res.text(), "the API keeps used machines behind an account").not.toContain("AMS 39");
    }
  });

  test("a new customer's search survives registration", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, USED);
    await page.goto("/vending-trader");
    const search = page.getByTestId("trader-search");
    await search.getByLabel("Keyword").fill("drink");
    await search.getByLabel("State").selectOption("TX");
    await search.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/\/signup\?/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/vending-trader/browse?q=drink&state=TX");
    await expect(page.getByTestId("onboarding-wizard")).toContainText("browse pre-owned vending machines");
    await registerWithEmail(page, { first: "Synthetic", last: "Buyer", email: "trader-buyer@example.test" });
    const users = await mockState<{ email: string; user_metadata: Record<string, unknown> }>(request, "auth_users");
    expect(users.find((u) => u.email === "trader-buyer@example.test")?.user_metadata).toMatchObject({ signup_intent: "equipment", signup_next: "/vending-trader/browse?q=drink&state=TX" });
  });

  test("signing in returns to the machine, and a missing phone or address is asked for first", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, USED);
    await signIn(page, "operator", `/vending-trader/${COMBO}`);
    await expect(page).toHaveURL(`/vending-trader/${COMBO}`);
    await page.context().clearCookies();
    await signIn(page, "legacyIncomplete", `/vending-trader/${COMBO}`);
    await expect(page).not.toHaveURL(`/vending-trader/${COMBO}`);
    await page.goto("/vending-trader/browse?state=TX");
    await expect(page).not.toHaveURL(/\/vending-trader\/browse\?state=TX$/);
    await expect(page.getByTestId("trader-results")).toHaveCount(0);
  });
});

test.describe("searching the inventory", () => {
  test.beforeEach(async ({ request, page, blockedRequests: _blocked }) => {
    await stock(request, [...USED, ...NOT_USED]);
    await signIn(page, "operator", "/vending-trader/browse");
  });

  test("lists approved used machines only, newest first, in stable pages", async ({ page }) => {
    await expect(count(page)).toHaveText("Showing 1 to 12 of 14 machines");
    const first = await titles(page);
    expect(first[0]).toBe("Snack Machine Lot 14");
    await page.getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL("/vending-trader/browse?page=2");
    await expect(count(page)).toHaveText("Showing 13 to 14 of 14 machines");
    const all = [...first, ...(await titles(page))];
    expect(new Set(all).size).toBe(14);
    expect(all.join()).not.toContain("HIDDEN");
    await page.goto("/vending-trader/browse?page=99");
    await expect(count(page)).toHaveText("Showing 1 to 12 of 14 machines");
    const html = await page.content();
    for (const secret of SECRETS) expect(html, secret).not.toContain(secret);
  });

  test("filters, chips, clearing and the back button agree with the address", async ({ page }) => {
    const side = page.getByTestId("filter-sidebar");
    await side.getByLabel("Category").selectOption("snack");
    await side.getByLabel("State").selectOption("TX");
    await side.getByLabel("Max price").fill("1500");
    await side.getByRole("button", { name: "Apply Filters" }).click();
    await expect(page).toHaveURL("/vending-trader/browse?category=snack&max=1500&state=TX");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Snack Machines");
    await expect(count(page)).toHaveText("1 machine");
    expect(await titles(page)).toEqual(["AP 113 Snack Machine"]);

    await page.getByRole("link", { name: "Remove filter: Up to $1,500" }).click();
    await expect(page).toHaveURL("/vending-trader/browse?category=snack&state=TX");
    await expect(count(page)).toHaveText("5 machines");
    await expect(side.getByLabel("Max price")).toHaveValue("");
    await page.goBack();
    await expect(count(page)).toHaveText("1 machine");
    await expect(side.getByLabel("Max price")).toHaveValue("1500");
    await page.goForward();
    await expect(count(page)).toHaveText("5 machines");
    await page.getByTestId("active-filters").getByRole("link", { name: "Clear All" }).click();
    await expect(page).toHaveURL("/vending-trader/browse");
    await expect(side.getByLabel("Category")).toHaveValue("");
  });

  const SEARCHES: Array<[string, string[]]> = [
    ["q=royal+drink", ["Royal Vendors 660 Drink Machine"]],
    ["make=AUTOMATIC+PRODUCTS", ["PPE Vending Machine", "AP 113 Snack Machine"]],
    ["condition=for_parts", ["Cabinet for Parts"]],
    ["category=other", ["Older vending machine", "Cabinet for Parts"]],
    ["category=specialty", ["PPE Vending Machine"]],
    ["delivery=1&reader=1", ["AMS 39 Combo Machine"]],
    ["min=3000&sort=price-low", ["AMS 39 Combo Machine", "Smart Cooler, Two Door", "Micro Market Setup"]],
    ["max=1000&sort=price-high", ["Royal Vendors 660 Drink Machine", "Cabinet for Parts"]],
  ];
  for (const [query, expected] of SEARCHES) {
    test(`finds the right machines for ${query}`, async ({ page }) => {
      await page.goto(`/vending-trader/browse?${query}`);
      await expect(count(page)).toHaveText(`${expected.length} machine${expected.length === 1 ? "" : "s"}`);
      expect(await titles(page)).toEqual(expected);
    });
  }

  test("sorts by price with unpriced machines last, and offers only makes in stock", async ({ page }) => {
    await page.locator("#bar-sort").selectOption("price-low");
    await expect(page).toHaveURL("/vending-trader/browse?sort=price-low");
    expect((await titles(page))[0]).toBe("Cabinet for Parts");
    await page.getByRole("link", { name: "Next" }).click();
    await expect(cards(page).last()).toContainText("Ask for price");
    const makes = await page.getByTestId("filter-sidebar").getByLabel("Brand or manufacturer").locator("option").allInnerTexts();
    expect(makes).toEqual(["All brands", "AMS", "Automatic Products", "Fastcorp", "Royal Vendors", "Saeco", "Synthetic"]);
  });

  test("explains a search with no matches", async ({ page }) => {
    await page.goto("/vending-trader/browse?q=submarine&state=TX");
    const none = page.getByTestId("trader-no-matches");
    await expect(none).toContainText("No machines match your search.");
    await expect(none.getByRole("link", { name: "Explore New Machines" })).toHaveAttribute("href", "/explore#machines");
    await none.getByRole("link", { name: "Clear Filters" }).click();
    await expect(cards(page)).toHaveCount(12);
  });

  test("the phone drawer filters, resets, traps focus and closes with Escape", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const open = page.getByTestId("open-filters");
    const drawer = page.getByTestId("filter-drawer");
    await open.click();
    await expect(drawer).toBeVisible();
    for (let i = 0; i < 14; i++) await page.keyboard.press("Tab");
    expect(await drawer.evaluate((d) => d.contains(document.activeElement) || document.activeElement === document.body)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(open).toBeFocused();

    await open.click();
    await drawer.getByLabel("Condition (seller-reported)").selectOption("good");
    await drawer.getByLabel("Seller offers delivery").check();
    await drawer.getByRole("button", { name: "Show results" }).click();
    await expect(drawer).toBeHidden();
    await expect(page).toHaveURL("/vending-trader/browse?condition=good&delivery=1");
    await expect(open).toHaveText("Filters (2)");
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
    await open.click();
    await drawer.getByRole("link", { name: "Reset" }).click();
    await expect(drawer).toBeHidden();
    await expect(page).toHaveURL("/vending-trader/browse");
  });
});

test.describe("a machine's page", () => {
  test.beforeEach(async ({ request, blockedRequests: _blocked }) => stock(request, [...USED, ...NOT_USED]));

  test("shows the seller's facts as the seller's, and returns to the same results", async ({ page }) => {
    await signIn(page, "operator", "/vending-trader/browse?category=combination&sort=price-low");
    await cards(page).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("AMS 39 Combo Machine");
    await expect(page).toHaveTitle(/^Used Machine Details/);
    const main = page.locator("main");
    for (const text of ["$3,200", "Tampa, FL", "Condition: Like New", "reported by the seller", "Seller offers installation", "780 lb", "Used in one office"]) await expect(main).toContainText(text);
    await expect(main).not.toContainText(/buy now|add to cart|warranty|\$149/i);
    const html = await page.content();
    for (const secret of SECRETS) expect(html, secret).not.toContain(secret);
    await page.getByRole("link", { name: "Back to results" }).click();
    await expect(page).toHaveURL("/vending-trader/browse?category=combination&sort=price-low");
  });

  test("the gallery steps, picks, enlarges and closes", async ({ page }) => {
    await signIn(page, "operator", `/vending-trader/${COMBO}`);
    const gallery = page.getByTestId("gallery");
    await expect(gallery).toContainText("1 / 3");
    await gallery.getByRole("button", { name: "Next photo" }).first().click();
    await expect(gallery).toContainText("2 / 3");
    await gallery.getByRole("button", { name: "Show photo 3" }).click();
    await gallery.getByRole("button", { name: "Enlarge photo" }).click();
    const box = page.getByTestId("lightbox");
    await expect(box).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(box.getByRole("img")).toHaveAttribute("alt", "AMS 39 Combo Machine, photo 1 of 3");
    await box.getByRole("button", { name: "Close photo" }).click();
    await expect(box).toBeHidden();
  });

  test("an incomplete listing still reads well", async ({ page }) => {
    await signIn(page, "operator", `/vending-trader/${traderId(10)}`);
    await expect(page.getByTestId("trader-summary")).toContainText("Ask for price");
    await expect(page.getByTestId("no-photo").first()).toBeVisible();
    await expect(page.locator("main")).toContainText("The seller hasn't added a description.");
    await expect(page.locator("main")).not.toContainText(/null|undefined|NaN/);
  });

  test("suggests other live used machines, nearest first", async ({ page }) => {
    await signIn(page, "operator", `/vending-trader/${traderId(2)}`);
    const related = page.getByTestId("trader-related");
    await expect(related.locator("h3")).toHaveText(["Cabinet for Parts"]);
    await page.goto(`/vending-trader/${traderId(1)}`);
    await expect(related.locator("h3")).toHaveText(["Snack Machine Lot 14", "Snack Machine Lot 13", "Snack Machine Lot 12"]);
  });

  test("unapproved, sold, new and manufacturer machines have no page", async ({ page }) => {
    await signIn(page, "operator", "/vending-trader/browse");
    for (const row of [...NOT_USED, { id: "not-a-listing" }]) {
      await page.goto(`/vending-trader/${row.id}`);
      await expect(page.getByTestId("trader-unavailable"), String(row.id)).toBeVisible();
    }
  });
});

test.describe("asking about a machine", () => {
  test.beforeEach(async ({ request, blockedRequests: _blocked }) => stock(request, [...USED, ...NOT_USED]));
  const saved = (request: APIRequestContext) => mockState<Record<string, unknown>>(request, "commerce_listing_inquiries");

  test("an inquiry is saved once against the machine and the team is told", async ({ page, request }) => {
    await signIn(page, "newOperator", `/vending-trader/${COMBO}`);
    await page.getByRole("button", { name: "Ask a Question" }).click();
    await page.getByLabel("Your question").fill("Does it fit a 36 inch door?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByTestId("inquiry-sent")).toContainText("This is not an order.");
    expect(await saved(request)).toMatchObject([{ user_id: id("newOperator"), machine_listing_id: COMBO, message: "Vending Trader question: Does it fit a 36 inch door?" }]);
    await expect.poll(async () => (await outbox(request)).filter((m) => m.subject?.includes("Vending Trader inquiry: AMS 39")).length).toBe(1);

    await page.reload();
    await page.getByRole("button", { name: "Ask a Question" }).click();
    await page.getByLabel("Your question").fill("Does it fit a 36 inch door?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByTestId("inquiry-sent")).toBeVisible();
    expect(await saved(request), "the same message is not repeated").toHaveLength(1);
    // Interest in a machine is not a purchase, and creates no sales lead.
    expect((await mockState<{ business_name: string }>(request, "sales_leads")).filter((l) => /AMS|Trader/.test(JSON.stringify(l)))).toEqual([]);
  });

  test("the API refuses guests, missing contact details, empty questions, hidden machines and floods", async ({ request }) => {
    const post = (listing: string, headers: Record<string, string>, data: unknown) => request.post(`/api/machine-listings/${listing}/inquiry`, { headers, data });
    const buyer = await auth(request, "newOperator");
    expect((await post(COMBO, {}, { kind: "interest" })).status()).toBe(401);
    expect((await post(COMBO, await auth(request, "legacyIncomplete"), { kind: "interest" })).ok()).toBe(false);
    expect((await post(COMBO, buyer, { kind: "question", message: "  " })).status()).toBe(400);
    expect((await post(COMBO, buyer, { kind: "interest", price: 1 })).status()).toBe(400);
    for (const row of NOT_USED) expect((await post(row.id, buyer, { kind: "interest" })).status(), row.title).toBe(404);
    expect(await saved(request)).toHaveLength(0);
    for (let i = 0; i < 5; i++) expect((await post(COMBO, buyer, { kind: "question", message: `Question ${i}` })).status()).toBe(201);
    expect((await post(COMBO, buyer, { kind: "question", message: "One more" })).status()).toBe(429);
  });
});

test.describe("selling", () => {
  test("a seller's machine waits for approval, then appears, and leaves when it sells", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, []);
    await signIn(page, "newOperator", "/vending-trader/sell");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sell Your Vending Machine");
    await expect(page.locator("main")).not.toContainText(/commission|15%|payout/i);
    await page.getByRole("link", { name: "Start My Listing" }).first().click();
    await expect(page).toHaveURL("/post-machine");
    await page.getByLabel(/Listing Title/).fill("Synthetic Seller Machine");
    await page.locator("#city").fill("Waco");
    await page.locator("#state").selectOption("TX");
    await page.locator('button[type="submit"]').click();
    expect(await page.locator("#condition").evaluate((el: HTMLSelectElement) => el.validity.valueMissing), "condition is required").toBe(true);
    await page.locator("#condition").selectOption("good");
    await page.locator('button[type="submit"]').click();
    await expect(page.getByTestId("machine-listing-confirmation")).toContainText("appears on Vending Trader");

    const find = async () => (await mockState<Record<string, unknown>>(request, "machine_listings")).find((l) => l.title === "Synthetic Seller Machine")!;
    const listing = await find();
    expect(listing).toMatchObject({ created_by: id("newOperator"), status: "pending", condition: "good" });
    await page.getByRole("link", { name: "View My Listings" }).click();
    const mine = page.getByTestId("my-machines");
    await expect(mine.getByTestId("my-machine")).toContainText("In review");
    const live = `/vending-trader/${listing.id}`;
    await page.goto(live);
    await expect(page.getByTestId("trader-unavailable"), "not visible before approval").toBeVisible();

    const admin = await auth(request, "admin");
    await request.patch(`/api/admin/machine-listings/${listing.id}`, { headers: admin, data: { status: "active" } });
    await page.goto("/my-listings");
    await expect(mine.getByTestId("my-machine")).toContainText("Published");
    await mine.getByRole("link", { name: "View listing" }).click();
    await expect(page).toHaveURL(live);
    await page.goto("/vending-trader");
    await expect(page.getByTestId("trader-available").locator(`a[href="${live}"]`), "approval shows on the public page at once").toBeVisible();

    await request.patch(`/api/admin/machine-listings/${listing.id}`, { headers: admin, data: { status: "sold" } });
    await page.goto("/vending-trader");
    await expect(page.getByTestId("trader-available").getByTestId("trader-empty")).toBeVisible();
  });

  test("sellers see only their own machines and cannot approve one", async ({ request, blockedRequests: _blocked }) => {
    await stock(request, [...USED, traderListing(60, { title: "Someone else's pending", status: "pending" })]);
    const seller = await auth(request, "newOperator");
    const body = await (await request.get("/api/machine-listings/mine", { headers: seller })).json();
    expect(body.listings.map((l: { title: string }) => l.title).sort()).toEqual(["AMS 39 Combo Machine", "Older vending machine"]);
    expect((await request.get("/api/machine-listings/mine")).status()).toBe(401);
    expect((await request.patch(`/api/admin/machine-listings/${traderId(60)}`, { headers: seller, data: { status: "active" } })).status()).toBe(403);
    expect((await request.get("/api/admin/machine-listings/inquiries", { headers: seller })).status()).toBe(403);
    expect((await request.get(`/api/machine-listings/${traderId(60)}`, { headers: seller })).status()).toBe(404);
    expect((await request.get(`/api/machine-listings/${traderId(60)}`, { headers: await auth(request, "operator") })).status()).toBe(200);
  });
});

test.describe("administrators", () => {
  test("see and filter each listing's marketplace, set a condition and read inquiries", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, [...USED.slice(0, 3), ...NOT_USED]);
    await request.post(`/api/machine-listings/${COMBO}/inquiry`, { headers: await auth(request, "newOperator"), data: { kind: "interest", message: "Pickup next week?" } });
    await signIn(page, "admin", "/admin");
    await page.getByRole("button", { name: /Machine Listings|Machines/ }).first().click();
    const filter = page.getByTestId("class-filter");
    await filter.getByRole("button", { name: /^Needs condition/ }).click();
    await expect(page.getByTestId("equipment-class")).toHaveText(["Needs condition"]);
    await page.getByTitle("Edit").click();
    await page.getByLabel("Condition").selectOption("fair");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(filter.getByRole("button", { name: /^Needs condition \(0\)/ })).toBeVisible();
    await filter.getByRole("button", { name: /^Manufacturer equipment/ }).click();
    // Three fixtures plus the seed listing, which has a wholesale price.
    await expect(page.getByTestId("equipment-class")).toHaveCount(4);
    await expect(page.getByTestId("admin-inquiry")).toContainText("Pickup next week?");
    await expect(page.getByTestId("admin-inquiry")).toContainText("New Operator");
  });
});

test.describe("across the site", () => {
  test("menus, homepage and dashboards lead to new and used equipment separately", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, USED);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.getByTestId("home-marketplace-vending-trader")).toContainText("14 used machines listed");
    const header = page.locator("header").first();
    expect(await header.evaluate((h) => h.scrollWidth <= h.clientWidth), "the menu fits at 1280px").toBe(true);
    await signIn(page, "operator");
    await expect(page.getByTestId("home-established-operator").locator('a[href="/vending-trader/browse"]')).toBeVisible();
    const nav = page.getByTestId("primary-nav");
    await nav.getByRole("button", { name: "Equipment" }).click();
    for (const [name, href] of [[/^Shop New Machines/, "/explore#machines"], [/^Vending Trader/, "/vending-trader"], [/^Sell Your Machine/, "/vending-trader/sell"], [/^Equipment Financing/, "/services/financing"]] as const) {
      await expect(nav.getByRole("link", { name })).toHaveAttribute("href", href);
    }
  });

  test("existing equipment pages keep working", async ({ page, request, blockedRequests: _blocked }) => {
    await stock(request, [NOT_USED[4]]);
    await signIn(page, "operator", `/machines-for-sale/${NEW_MACHINE}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("HIDDEN new");
    await page.goto("/machines-for-sale");
    await expect(page).toHaveURL("/smart-coolers");
  });

  test("every page fits every screen width", async ({ page, request, blockedRequests: _blocked }) => {
    test.setTimeout(120_000);
    const long = traderListing(70, { title: `Refurbished${"VeryLongUnbrokenName".repeat(5)}`, machine_make: "M".repeat(60), machine_model: "X".repeat(60), description: "D".repeat(300) });
    await stock(request, [...USED, long]);
    await signIn(page, "operator", "/vending-trader");
    const paths = ["/vending-trader", "/vending-trader/browse", "/vending-trader/browse?q=submarine", `/vending-trader/${COMBO}`, `/vending-trader/${long.id}`, "/vending-trader/sell", "/my-listings", "/post-machine"];
    for (const path of paths) {
      await page.goto(path);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        expect(await fits(page), `${path} at ${width}px`).toBe(true);
      }
      expect(await page.locator("h1").count(), `${path} has one main heading`).toBe(1);
    }
  });
});

// Leaves the cached public figures as the seed has them.
test.afterAll(async ({ request }) => {
  await request.post(`${MOCK}/__mock/reset`);
  await stock(request, []);
});

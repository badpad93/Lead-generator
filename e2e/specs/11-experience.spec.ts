import { test, expect, signIn, tokenFor, email, id, mockState, outbox, MOCK, type PersonaKey } from "../support";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { PASSWORD } from "../fixtures/personas.mjs";

// Sprint 2: homepage, service journeys, contact capture, intent kept through verification,
// interest onboarding, capability-based navigation and personalized homes. Synthetic data only.

const SERVICE_SLUGS = [
  "ai-vending", "equipment", "financing", "location-services", "location-marketplace",
  "coffee", "workplace-coffee", "business-vending", "locators", "suppliers",
];
const DESKTOP = { width: 1440, height: 900 };
const NEWCOMER = { first: "Synthetic", last: "Newcomer", email: "e2e+newcomer@example.test" };

const APPLY_LABEL = "Start Your Financing Application";
const APPLY_SUBTITLE = "No credit check required";
const APPLY_CONTEXT = "Applies to initial SBA pre-qualification only.";
const APPLY_DESCRIPTION = `${APPLY_SUBTITLE} ${APPLY_CONTEXT}`;
const DISCLAIMER = "SBA financing through our lending partner. Subject to lender approval.";

async function expectApplyCta(section: Locator) {
  const link = section.getByRole("link", { name: APPLY_LABEL, exact: true });
  await expect(link).toHaveAttribute("href", "/financing");
  await expect(section.getByText(APPLY_SUBTITLE, { exact: true })).toBeVisible();
  await expect(section.getByText(APPLY_CONTEXT, { exact: true })).toBeVisible();
  await expect(section).toContainText(DISCLAIMER);
  await expectVisibleKeyboardFocus(link);
  return link;
}

/** Leaves the link and tabs back to it, so it is reached from the keyboard
 * and :focus-visible applies, then checks that an outline is drawn. */
async function expectVisibleKeyboardFocus(link: Locator) {
  const { keyboard } = link.page();
  await link.focus();
  await keyboard.press("Shift+Tab");
  await expect(link).not.toBeFocused();
  await keyboard.press("Tab");
  await expect(link).toBeFocused();
  const focus = await link.evaluate((el) => {
    const style = getComputedStyle(el);
    return { visible: el.matches(":focus-visible"), outline: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(focus.visible).toBe(true);
  expect(focus.outline).not.toBe("none");
  expect(focus.width).toBeGreaterThan(0);
}

type AuthUser = { email: string; user_metadata: Record<string, unknown> };
type Lead = { email: string; notes: string | null };

async function primaryNav(page: Page) {
  const nav = page.getByTestId("primary-nav");
  await expect(nav).toBeVisible();
  return nav;
}

async function experience(request: APIRequestContext, key: PersonaKey) {
  const res = await request.get("/api/account/experience", { headers: { Authorization: `Bearer ${await tokenFor(request, key)}` } });
  expect(res.status()).toBe(200);
  return res.json() as Promise<{ kind: string; capabilities: string[]; navigation: { groups: Array<{ label: string }> } }>;
}

test.describe("guest", () => {
  test.use({ viewport: DESKTOP });

  test("homepage leads with the 10/10/10 offer and links straight to the SBA application", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/");
    const hero = page.getByTestId("home-offer");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("10 machines. 10 locations. 10-year financing.");
    await expect(hero.getByTestId("home-offer-terms")).toContainText("$0 down");
    await expect(hero.getByTestId("home-offer-terms")).toContainText("No credit check to apply");
    const apply = hero.getByTestId("home-apply-financing");
    await expect(apply).toHaveText(APPLY_LABEL);
    await expect(apply).toHaveAttribute("href", "/financing");
    await expect(apply).toHaveAccessibleDescription(APPLY_DESCRIPTION);
    await expectApplyCta(hero);
    const closingApply = await expectApplyCta(page.getByTestId("home-closing"));
    await expect(closingApply).toHaveAccessibleDescription(APPLY_DESCRIPTION);
    await expect(hero.getByRole("link", { name: "Create Your Free Account" })).toHaveAttribute("href", "/signup");
    await expect(hero.getByRole("link", { name: /Sign in/ })).toBeVisible();
    const video = hero.getByTestId("home-hero-video").locator("video");
    await expect(video).toHaveAttribute("poster", "/videos/smart-coolers-hero-poster.jpg");
    await expect(video).toHaveAttribute("data-variant", "full");
    await expect(video.locator("source")).toHaveCount(2);
    expect(await video.evaluate((v: HTMLVideoElement) => v.muted && v.loop && v.autoplay)).toBe(true);
    await apply.click();
    await expect(page).toHaveURL(/\/financing$/);
    await expect(page.getByRole("heading", { name: "About you", exact: true })).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toHaveText("About you");
  });

  test("the SBA wizard validates, keeps answers through review and posts only on final submit", async ({ page, blockedRequests: _blocked }) => {
    const posts: Array<Record<string, unknown>> = [];
    page.on("request", (r) => void (r.method() === "POST" && new URL(r.url()).pathname === "/api/financing" && posts.push(r.postDataJSON())));
    await page.goto("/financing");
    const heading = (name: string) => page.getByRole("heading", { name, exact: true });
    const press = async (name: string) => {
      await page.getByRole("button", { name, exact: true }).focus();
      await page.keyboard.press("Enter");
    };
    const fullName = page.getByLabel("Full Name *");
    const emailInput = page.getByLabel("Email *");
    await expect(page.getByText("Step 1 of 4: About you")).toBeVisible();
    await expect(page.getByLabel("Credit Score Range")).toBeHidden();
    await fullName.fill("   ");
    await emailInput.fill("not-an-email");
    await press("Continue");
    await expect(fullName).toBeFocused();
    await expect(fullName).toHaveAccessibleDescription("Enter your full name.");
    await expect(emailInput).toHaveAttribute("aria-invalid", "true");

    await fullName.fill(" Synthetic Applicant ");
    await emailInput.fill("e2e+wizard@example.test");
    await page.getByLabel("Phone *").fill("512-555-0142");
    await emailInput.press("Enter");
    await expect(page.getByText("Step 1 of 4: About you")).toBeVisible();
    await press("Continue");
    await expect(heading("Financial profile")).toBeFocused();
    await page.getByLabel("Any outstanding tax liens?").selectOption("no");
    await press("Back");
    await expect(heading("About you")).toBeFocused();
    await expect(fullName).toHaveValue(" Synthetic Applicant ");
    await press("Continue");
    await expect(page.getByLabel("Any outstanding tax liens?")).toHaveValue("no");
    await press("Continue");

    await expect(heading("Background and declarations")).toBeFocused();
    await press("Continue");
    const boxes = page.getByRole("checkbox");
    await expect(boxes.first()).toBeFocused();
    await expect(boxes.first()).toHaveAttribute("aria-invalid", "true");
    await boxes.first().check();
    await boxes.nth(1).check();
    await press("Continue");

    await expect(heading("Review and submit")).toBeFocused();
    const profile = page.getByRole("region", { name: "Financial profile" });
    await expect(profile.locator("dl > div", { hasText: "tax liens" }).locator("dd")).toHaveText("No");
    await expect(profile.locator("dl > div", { hasText: "bankruptcy" }).locator("dd")).toHaveText("Not answered");
    await press("Edit Financial profile");
    await expect(heading("Financial profile")).toBeFocused();
    await page.getByLabel("Annual Income").fill(" $75,000 ");
    await press("Return to review");
    await expect(heading("Review and submit")).toBeFocused();
    await expect(profile).toContainText("$75,000");
    expect(posts).toHaveLength(0);
    await press("Submit Pre-Qualification Application");
    await expect(page.getByRole("heading", { name: "Application Submitted" })).toBeVisible();
    expect(posts).toEqual([{
      full_name: "Synthetic Applicant", email: "e2e+wizard@example.test", phone: "512-555-0142",
      date_of_birth: null, citizenship_status: null, credit_score_range: null, net_worth_range: null,
      annual_income: "$75,000", has_verifiable_income: false, has_tax_liens: false, has_bankruptcy: false, has_judgments: false,
      has_felony: false, has_legal_actions: false, has_federal_debt: false, agreed_provide_docs: true, agreed_accurate_info: true,
    }]);
  });

  test("the SBA wizard restores a draft after sign-in without the date of birth or attestations", async ({ page, blockedRequests: _blocked }) => {
    const query = "quote=synthetic-quote&plan=synthetic-plan&machine=11111111-2222-4333-8444-555555555555";
    await page.goto(`/financing?${query}`);
    const next = page.getByRole("button", { name: "Continue", exact: true });
    await page.getByLabel("Full Name *").fill("Synthetic Operator");
    await page.getByLabel("Email *").fill(email("operator"));
    await page.getByLabel("Phone *").fill("512-555-0150");
    await page.getByLabel("Date of Birth").fill("1990-01-01");
    await next.click();
    await page.getByLabel("Credit Score Range").selectOption("750+");
    await next.click();
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await next.click();
    await page.getByRole("button", { name: "Submit Pre-Qualification Application" }).click();

    await page.getByRole("link", { name: /Sign in to finish your application/ }).click();
    await page.getByPlaceholder("you@example.com").fill(email("operator"));
    await page.getByPlaceholder("Enter your password").fill(PASSWORD);
    await page.locator('button[type="submit"]').first().click();
    await expect(page).toHaveURL(`/financing?${query}&resume=1`);
    await expect(page.getByTestId("financing-restored")).toBeVisible();
    await expect(page.getByLabel("Date of Birth")).toHaveValue("");
    await next.click();
    await expect(page.getByLabel("Credit Score Range")).toHaveValue("750+");
    await next.click();
    for (const box of await page.getByRole("checkbox").all()) await expect(box).not.toBeChecked();
  });

  test("the rest of the homepage still introduces every service", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/");
    const nav = await primaryNav(page);
    await expect(nav).toContainText("Services");
    await expect(nav).not.toContainText("CRM");
    await nav.getByRole("button", { name: "Services" }).click();
    for (const slug of SERVICE_SLUGS) await expect(nav.locator(`a[href="/services/${slug}"]`)).toBeVisible();
  });

  test("every service journey ends in registration that remembers where it started", async ({ page, blockedRequests: _blocked }) => {
    for (const slug of SERVICE_SLUGS) {
      await page.goto(`/services/${slug}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByTestId("service-signup")).toHaveAttribute("href", new RegExp(`^/signup\\?intent=${slug}`));
    }
  });

  test("link previews carry each page's own text and the site image", async ({ page, blockedRequests: _blocked }) => {
    const meta = (prop: string) => page.locator(`meta[property="${prop}"], meta[name="${prop}"]`).first();
    await page.goto("/services/coffee");
    await expect(page).toHaveTitle("Commercial Coffee Programs | Vending Connector");
    await expect(meta("og:title")).toHaveAttribute("content", "Commercial Coffee Programs | Vending Connector");
    await expect(meta("og:url")).toHaveAttribute("content", /\/services\/coffee$/);
    await expect(meta("og:image")).toHaveAttribute("content", /\/og-image\.png$/);
    await expect(meta("twitter:title")).toHaveAttribute("content", "Commercial Coffee Programs | Vending Connector");
    await page.goto("/");
    await expect(meta("og:image")).toHaveAttribute("content", /\/og-image\.png$/);
    await expect(meta("og:site_name")).toHaveAttribute("content", "Vending Connector");
    await expect(meta("twitter:title")).toHaveAttribute("content", "Vending Connector | Everything your vending business needs");
  });

  test("How It Works is public and explains every use case", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/how-it-works");
    await expect(page).toHaveURL(/\/how-it-works$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Every way to use Vending Connector");
    const cards = page.getByTestId("use-case");
    await expect(cards).toHaveCount(14);
    await expect(cards.first()).toContainText("10/10/10");
    await expect(cards.first()).toContainText("No credit check to apply");
    for (const slug of SERVICE_SLUGS) await expect(page.locator(`[data-testid="use-case"] a[href="/services/${slug}"]`).first()).toBeAttached();
    // Public destinations are linked directly; the rest go through signup and come back.
    await expect(page.getByTestId("start-ten-ten-ten")).toHaveAttribute("href", "/financing");
    const offerCard = page.locator("#ten-ten-ten");
    await expectApplyCta(offerCard);
    await expect(offerCard.getByRole("group", { name: APPLY_LABEL })).toHaveAccessibleDescription(APPLY_DESCRIPTION);
    await expect(page.locator("#financing")).not.toContainText(APPLY_SUBTITLE);
    // Only the 10/10/10 card's arrow is kept from shrinking.
    await expect(offerCard.getByTestId("start-ten-ten-ten").locator("svg")).toHaveClass(/shrink-0/);
    await expect(page.getByTestId("start-financing").locator("svg")).not.toHaveClass(/shrink-0/);
    const closingApply = await expectApplyCta(page.getByTestId("how-it-works-closing"));
    await expect(closingApply).toHaveAccessibleDescription(APPLY_DESCRIPTION);
    await expect(page.getByTestId("start-location-marketplace")).toHaveAttribute("href", "/signup?intent=location-marketplace&next=%2Fbrowse-requests");
    await expect(page.getByTestId("start-routes")).toHaveAttribute("href", "/signup?next=%2Froutes-for-sale");
    for (const id of ["coffee", "workplace-coffee"]) {
      const card = page.locator(`#${id}`);
      await expect(card).toContainText("approved automatically");
      await expect(card).not.toContainText("reviewed by our team");
      await expect(card).not.toContainText("Once approved");
    }
    await page.getByRole("navigation", { name: "Use cases" }).getByRole("link", { name: "Workplace coffee" }).click();
    await expect(page).toHaveURL(/#workplace-coffee$/);
    await expect(page.locator("#workplace-coffee")).toBeInViewport();
  });

  test("the personalized APIs refuse signed-out callers", async ({ request, blockedRequests: _blocked }) => {
    expect((await request.get("/api/account/experience")).status()).toBe(401);
    expect((await request.get("/api/account/home")).status()).toBe(401);
    expect((await request.post("/api/account/interests", { data: { interests: ["start_business"] } })).status()).toBe(401);
  });
});

test.describe("registration and onboarding", () => {
  test.use({ viewport: DESKTOP });

  test("signing up from the coffee page collects contact details and keeps the intent through verification", async ({ page, request, blockedRequests: _blocked }) => {
    await page.goto("/services/coffee");
    await page.getByTestId("service-signup").click();
    await expect(page).toHaveURL(/\/signup\?intent=coffee/);
    const form = page.locator("form");
    await expect(form.locator("input:not([type=hidden])")).toHaveCount(9);
    await expect(page.getByRole("button", { name: /Google/ })).toBeVisible();

    await page.getByLabel("First name").fill(NEWCOMER.first);
    await page.getByLabel("Last name").fill(NEWCOMER.last);
    await page.getByLabel("Email").fill(NEWCOMER.email);
    await page.getByLabel("Phone number").fill("512-555-0123");
    await page.getByLabel("Street address").fill("4 Test Way");
    await page.getByLabel("City").fill("Austin");
    await page.getByLabel("State").fill("TX");
    await page.getByLabel("ZIP code").fill("78701");
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Create Your Free Account" }).click();
    await expect(page).toHaveURL(/\/check-email/);
    const user = (await mockState<AuthUser>(request, "auth_users")).find((u) => u.email === NEWCOMER.email);
    expect(user?.user_metadata).toMatchObject({ signup_intent: "coffee" });
    const leads = (await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === NEWCOMER.email);
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ phone: "512-555-0123", address: "4 Test Way", city: "Austin", state: "TX", zip_code: "78701" });
    const verifyMail = (await outbox(request)).find((m) => m.to === NEWCOMER.email);
    const token = /verify-email\?token=([a-f0-9]+)/.exec(verifyMail?.html ?? "")?.[1];
    expect(token, "verification link").toBeTruthy();
    await page.goto(`/verify-email?token=${token}`);
    await page.getByRole("link", { name: "Sign In" }).click();
    await page.getByPlaceholder("you@example.com").fill(NEWCOMER.email);
    await page.getByPlaceholder("Enter your password").fill(PASSWORD);
    await page.locator('button[type="submit"]').first().click();

    await expect(page).toHaveURL(/\/welcome/);
    await expect(page.getByRole("heading", { name: "What brings you to Vending Connector?" })).toBeVisible();
    await expect(page.locator('[data-interest="offer_coffee"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator('[data-interest="purchase_equipment"]').click();
    await expect(page.locator('[data-interest="purchase_equipment"]')).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/coffee/);

    const after = (await mockState<AuthUser>(request, "auth_users")).find((u) => u.email === NEWCOMER.email);
    expect(after?.user_metadata.interests).toEqual(expect.arrayContaining(["offer_coffee", "purchase_equipment"]));
    expect(after?.user_metadata.onboarding_completed_at).toBeTruthy();
    const lead = (await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === NEWCOMER.email);
    expect(lead).toHaveLength(1);
    expect(lead[0].notes).toContain("Interests:");
    const welcomes = (await outbox(request)).filter((m) => m.to === NEWCOMER.email && /welcome/i.test(m.subject ?? ""));
    expect(welcomes).toHaveLength(1);
  });

  test("a second registration with the same email creates no second account or lead", async ({ request, blockedRequests: _blocked }) => {
    const body = { first_name: NEWCOMER.first, last_name: NEWCOMER.last, email: NEWCOMER.email, password: PASSWORD, phone: "512-555-0123", address: "4 Test Way", city: "Austin", state: "TX", zip: "78701", intent: "equipment" };
    expect((await request.post("/api/auth/signup-email", { data: body })).status()).toBe(200);
    expect((await request.post("/api/auth/signup-email", { data: body })).status()).toBe(409);
    expect((await mockState<AuthUser>(request, "auth_users")).filter((u) => u.email === NEWCOMER.email)).toHaveLength(1);
    expect((await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === NEWCOMER.email)).toHaveLength(1);
  });

  test("choosing interests never grants access", async ({ request, blockedRequests: _blocked }) => {
    const token = await tokenFor(request, "operator");
    const res = await request.post("/api/account/interests", {
      data: { interests: ["sell_locations", "sell_products", "offer_coffee"] }, headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).roleChanged).toBe(false);
    const exp = await experience(request, "operator");
    for (const cap of ["locator_tools", "supplier", "coffee_program", "admin", "sales_staff"]) expect(exp.capabilities).not.toContain(cap);
    const profile = (await mockState<{ id: string; role: string }>(request, "profiles")).find((p) => p.id === id("operator"));
    expect(profile?.role).toBe("operator");
  });

  test("an existing customer is not pushed into onboarding and is offered it on their home", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("link", { name: "Choose my goals" })).toBeVisible();
  });
});

const NAV_CASES: Array<{ key: PersonaKey; present: string[]; absent: string[] }> = [
  { key: "operator", present: ["Equipment", "Locations", "Financing", "Orders", "Resources"], absent: ["Coffee", "CRM", "Admin", "Earnings"] },
  { key: "coffeeOperator", present: ["Equipment", "Locations", "Coffee", "Financing", "Orders"], absent: ["CRM", "Admin"] },
  { key: "approvedLocator", present: ["Operator Requests", "Available Locations", "My Locations", "Earnings"], absent: ["Equipment", "Financing", "CRM"] },
  { key: "pendingLocator", present: ["Resources"], absent: ["Operator Requests", "Earnings", "Equipment", "CRM"] },
  { key: "rejectedLocator", present: ["Resources"], absent: ["Operator Requests", "Earnings", "My Locations", "CRM"] },
  { key: "coffeeCustomer", present: ["Order Coffee", "Order History"], absent: ["Equipment", "Locations", "Financing", "CRM"] },
  { key: "approvedSupplier", present: ["Orders", "Supplier Profile"], absent: ["Equipment", "Financing", "CRM", "Admin"] },
  { key: "business", present: ["Request Vending", "Find Operators"], absent: ["Equipment", "Earnings", "CRM"] },
  { key: "salesRep", present: ["CRM"], absent: ["Admin"] },
  { key: "admin", present: ["CRM", "Admin"], absent: [] },
];

test.describe("navigation by capability", () => {
  test.use({ viewport: DESKTOP });

  for (const c of NAV_CASES) {
    test(`${c.key} sees only the sections the account can use`, async ({ page, request, blockedRequests: _blocked }) => {
      await signIn(page, c.key);
      const nav = await primaryNav(page);
      for (const label of c.present) await expect(nav.getByText(label, { exact: true }).first()).toBeVisible();
      for (const label of c.absent) await expect(nav.getByText(label, { exact: true })).toHaveCount(0);
      const exp = await experience(request, c.key);
      expect(exp.navigation.groups.length).toBeLessThanOrEqual(7);
    });
  }

  test("the account menu holds settings and support", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    await page.getByRole("button", { name: "Account menu" }).click();
    const menu = page.getByTestId("account-menu");
    await expect(menu.getByRole("link", { name: "Profile & Settings" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Call Support" })).toHaveAttribute("href", "tel:+18888511462");
    await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible();
  });
});

const HOME_CASES: Array<{ key: PersonaKey; kind: string; testId: string; catalog?: RegExp }> = [
  { key: "newOperator", kind: "operator", testId: "home-new-operator", catalog: /Choose your equipment/ },
  { key: "operator", kind: "operator", testId: "home-established-operator", catalog: /Equipment purchased.*Browse equipment/ },
  { key: "coffeeOperator", kind: "operator", testId: "home-coffee" },
  { key: "approvedLocator", kind: "locator", testId: "home-locator" },
  { key: "coffeeCustomer", kind: "coffee_customer", testId: "home-coffee-customer" },
  { key: "business", kind: "business", testId: "home-business" },
  { key: "approvedSupplier", kind: "supplier", testId: "home-supplier" },
  { key: "admin", kind: "admin", testId: "home-staff" },
];

test.describe("How It Works when signed in", () => {
  test.use({ viewport: DESKTOP });

  test("start links go straight to the destination", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    await page.goto("/how-it-works");
    await expect(page.getByTestId("start-location-marketplace")).toHaveAttribute("href", "/browse-requests");
    await expect(page.getByTestId("start-ten-ten-ten")).toHaveAttribute("href", "/financing");
  });
});

test.describe("personalized homes", () => {
  test.use({ viewport: DESKTOP });

  for (const c of HOME_CASES) {
    test(`${c.key} gets the ${c.testId.replace("home-", "")} home`, async ({ page, blockedRequests: _blocked }) => {
      await signIn(page, c.key);
      await expect(page.getByTestId("personal-home")).toHaveAttribute("data-kind", c.kind);
      await expect(page.getByTestId(c.testId)).toBeVisible();
      await expect(page.locator('a[aria-label="Get Financing"]')).toHaveCount(0);
      if (!c.catalog) return;
      const link = page.getByTestId(c.testId).getByRole("link", { name: c.catalog });
      await expect(link).toHaveAttribute("href", "/smart-coolers");
      await link.click();
      // A string is resolved against baseURL and matched exactly, origin and path.
      await expect(page).toHaveURL("/smart-coolers");
    });
  }

  test("the established operator sees what needs attention from their own records", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    await expect(page.getByTestId("home-attention")).toContainText("Smart cooler installation");
    await page.getByTestId("primary-nav").getByRole("button", { name: "Orders" }).click();
    await expect(page.getByTestId("primary-nav").getByRole("link", { name: /^Purchases/ })).toHaveAttribute("href", "/your-leads");
  });

  test("a new operator's launch plan reflects real records only", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "newOperator");
    const steps = page.getByTestId("launch-steps");
    await expect(steps.getByLabel("Done")).toHaveCount(0);
    await expect(steps).toContainText("Choose your equipment");
  });

  test("coffee customers and coffee operators can reorder in one tap", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "coffeeCustomer");
    await expect(page.getByTestId("quick-reorder")).toHaveAttribute("href", "/coffee/orders/50000000-0000-4000-8000-000000000002");
  });

  test("a featured operator still sees their featured status, with nothing to buy", async ({ page, request, blockedRequests: _blocked }) => {
    await request.patch(`${MOCK}/rest/v1/profiles?id=eq.${id("operator")}`, { data: { featured: true } });
    await signIn(page, "operator");
    await expect(page.getByTestId("featured-status")).toContainText("Featured Operator");
    await expect(page.getByText("$29.99")).toHaveCount(0);
  });

  test("approved locators see their status and next steps", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "approvedLocator");
    await expect(page.getByTestId("locator-status")).toHaveAttribute("data-state", "approved");
  });
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the homepage financing links and subtitles fit beside the account actions", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/");
    for (const testId of ["home-offer", "home-closing"]) {
      const section = page.getByTestId(testId);
      const link = await expectApplyCta(section);
      await expect(link.locator("svg")).toBeVisible();
      await expect(link).toHaveClass(/bg-green-primary/);
      const actions = [section.getByRole("link", { name: "Create Your Free Account" })];
      // Only the hero also offers Sign in.
      if (testId === "home-offer") actions.push(section.getByRole("link", { name: /Sign in/ }));
      const parts = [link, section.getByText(APPLY_SUBTITLE, { exact: true }), section.getByText(APPLY_CONTEXT, { exact: true })];
      for (const part of parts) {
        const box = (await part.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
        expect(await part.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        // Stacked on a phone: every account action starts below every part.
        for (const action of actions) {
          const actionBox = (await action.boundingBox())!;
          expect(box.y + box.height).toBeLessThanOrEqual(actionBox.y);
        }
      }
    }
  });

  test("guests get the services and both account actions in the menu", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.getByTestId("mobile-nav");
    await expect(drawer).toContainText("Services");
    await expect(drawer.getByRole("link", { name: "Create Your Free Account" })).toBeVisible();
    await expect(drawer.getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  test("an operator's menu has the same sections as the desktop bar", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "coffeeOperator");
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.getByTestId("mobile-nav");
    for (const label of ["Equipment", "Locations", "Coffee", "Financing", "Orders"]) await expect(drawer.getByText(label, { exact: true }).first()).toBeVisible();
    await expect(drawer.getByText("CRM", { exact: true })).toHaveCount(0);
    await drawer.getByRole("link", { name: "Order History" }).first().click();
    await expect(page).toHaveURL(/\/coffee\/orders/);
    await expect(page.getByTestId("mobile-nav")).toHaveCount(0);
  });
});

test("an operator's email is never shown to another account", async ({ request, blockedRequests: _blocked }) => {
  const exp = await request.get("/api/account/experience", { headers: { Authorization: `Bearer ${await tokenFor(request, "coffeeCustomer")}` } });
  expect(JSON.stringify(await exp.json())).not.toContain(email("operator"));
});

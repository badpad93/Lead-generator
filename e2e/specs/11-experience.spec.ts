import { test, expect, signIn, tokenFor, email, id, mockState, outbox, registerViaApi, MOCK, type PersonaKey } from "../support";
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

// S4-01B: guests reach the application through the signup wizard; links
// that are not session-aware keep "/financing" and the sign-in gate sends
// guests on to the wizard with the destination kept.
const GUEST_APPLY_HREF = "/signup?intent=financing&next=%2Ffinancing";

async function expectApplyCta(section: Locator, href = "/financing") {
  const link = section.getByRole("link", { name: APPLY_LABEL, exact: true });
  await expect(link).toHaveAttribute("href", href);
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
    // S4-01B: the application needs an account, so a guest lands on the
    // financing-worded wizard and comes back to the form afterwards.
    await apply.click();
    await expect(page).toHaveURL(/\/signup\?intent=financing&next=%2Ffinancing$/);
    await expect(page.getByRole("heading", { name: "Let's Get Started", exact: true })).toBeVisible();
    await expect(page.getByTestId("onboarding-wizard")).toContainText("Create your free account to explore financing options and begin your application.");
  });

  test("homepage consultation goes directly to public Calendly with only approved pilot tags", async ({ page, blockedRequests: _blocked }) => {
    const booking = "https://calendly.com/james-apexaivending/james-padden-apex-ai-vending";
    await page.goto("/");
    const consult = page.getByTestId("home-consultation");
    await expect(consult).toHaveText("Book a Free Consultation");
    await expect(consult).toHaveAttribute("href", booking);
    await expectVisibleKeyboardFocus(consult);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?utm_source=meta&utm_medium=paid_social&utm_campaign=apex_101010_pilot&utm_content=vc_green&email=synthetic%40example.test&token=do-not-forward");
    const tagged = booking + "?utm_source=meta&utm_medium=paid_social&utm_campaign=apex_101010_pilot&utm_content=vc_green";
    await expect(consult).toHaveAttribute("href", tagged);
    const bounds = (await consult.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
    await expect(page.getByTestId("home-offer").getByRole("link", { name: APPLY_LABEL })).toHaveAttribute("href", "/financing");
    await expect(page.getByTestId("home-offer").getByRole("link", { name: "Create Your Free Account" })).toHaveAttribute("href", "/signup");

    // Mock the external booking page locally; no real network or appointment.
    await page.route("https://calendly.com/**", route => route.fulfill({
      contentType: "text/html",
      body: "<h1>Synthetic Calendly booking page</h1>",
    }));
    await consult.click();
    await expect(page).toHaveURL(tagged);
    await expect(page.getByRole("heading", { name: "Synthetic Calendly booking page" })).toBeVisible();
  });

  // S4-01B: the SBA wizard and draft-recovery tests moved to
  // 19-financing-account.spec.ts unchanged, now signed in (the form needs an account).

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

  test("a signed-in customer on a service page goes straight to the service, not to sign-up or sign-in", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    await page.goto("/services/financing");
    const actions = page.getByTestId("service-actions");
    await expect(actions).toHaveAttribute("data-signed-in", "true");
    await expect(page.getByTestId("service-signup")).toHaveCount(0);
    await expect(page.getByTestId("service-signin")).toHaveCount(0);
    const go = page.getByTestId("service-continue");
    await expect(go).toHaveText("Start your financing application");
    await expect(go).toHaveAttribute("href", "/financing");
    await go.click();
    await expect(page).toHaveURL("/financing");
    for (const slug of SERVICE_SLUGS) {
      await page.goto(`/services/${slug}`);
      await expect(page.getByTestId("service-continue"), slug).toBeVisible();
      await expect(page.getByTestId("service-signup"), slug).toHaveCount(0);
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
    // S4-01B: the application now needs a free account, so guests start through signup.
    await expect(page.getByTestId("start-ten-ten-ten")).toHaveAttribute("href", GUEST_APPLY_HREF);
    const offerCard = page.locator("#ten-ten-ten");
    await expectApplyCta(offerCard, GUEST_APPLY_HREF);
    await expect(offerCard).toContainText("Free account required.");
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
    expect((await request.get("/api/account/journey")).status()).toBe(401);
    expect((await request.post("/api/account/journey", { data: { type: "set_goals", goals: ["start_business"] } })).status()).toBe(401);
  });
});

test.describe("registration and onboarding", () => {
  test.use({ viewport: DESKTOP });

  test("signing up from the coffee page collects contact details and keeps the intent through verification", async ({ page, request, blockedRequests: _blocked }) => {
    await page.goto("/services/coffee");
    await page.getByTestId("service-signup").click();
    await expect(page).toHaveURL(/\/signup\?intent=coffee/);
    // S4-01E: contact details first (seven required fields), then the sign-in method.
    await expect(page.getByTestId("wizard-contact").locator("input:not([type=hidden]), select")).toHaveCount(7);
    await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0);
    await page.getByLabel("First Name").fill(NEWCOMER.first);
    await page.getByLabel("Last Name").fill(NEWCOMER.last);
    await page.getByLabel("Phone Number").fill("512-555-0123");
    await page.getByLabel("Street Address").fill("4 Test Way");
    await page.getByLabel("City").fill("Austin");
    await page.getByLabel("State").selectOption("TX");
    await page.getByLabel("ZIP Code").fill("78701");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("button", { name: /Continue with Google/ })).toBeVisible();
    expect((await mockState<AuthUser>(request, "auth_users")).some((u) => u.email === NEWCOMER.email), "no account before step 2").toBe(false);
    await page.getByTestId("signup-with-email").click();
    await page.getByLabel("Email").fill(NEWCOMER.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Create My Free Account" }).click();
    await expect(page).toHaveURL(/\/check-email/);
    const user = (await mockState<AuthUser>(request, "auth_users")).find((u) => u.email === NEWCOMER.email);
    expect(user?.user_metadata).toMatchObject({ signup_intent: "coffee" });
    const leads = (await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === NEWCOMER.email);
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ phone: "(512) 555-0123", address: "4 Test Way", city: "Austin", state: "TX", zip_code: "78701" });
    const verifyMail = (await outbox(request)).find((m) => m.to === NEWCOMER.email);
    const token = /verify-email\?token=([a-f0-9]+)/.exec(verifyMail?.html ?? "")?.[1];
    expect(token, "verification link").toBeTruthy();
    await page.goto(`/verify-email?token=${token}`);
    // S4-01B: the confirmation is wizard step 3; its own link (the header also has "Sign in").
    await page.getByTestId("wizard-verified").getByRole("link", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/login\?redirect=%2Fcoffee$/);
    await expect(page.getByRole("heading", { name: "Welcome Back" })).toBeVisible();
    await page.getByPlaceholder("you@example.com").fill(NEWCOMER.email);
    await page.getByPlaceholder("Enter your password").fill(PASSWORD);
    await page.locator('button[type="submit"]').first().click();

    // S4-01B: signup goes straight to the destination (no mandatory interest
    // step). The goal step stays available; it is checked here as the
    // same /welcome?next=&intent= URL the sign-in used to send people to.
    // S4-01C: the ten goal cards replace the Sprint 2 interests.
    await expect(page).toHaveURL(/\/coffee$/);
    await page.goto("/welcome?next=%2Fcoffee&intent=coffee");
    await expect(page.getByRole("heading", { name: "What brings you to Vending Connector?" })).toBeVisible();
    await expect(page.locator('[data-goal="coffee_services"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator('[data-goal="purchase_equipment"]').click();
    await expect(page.locator('[data-goal="purchase_equipment"]')).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Personalize My Dashboard" }).click();
    await expect(page).toHaveURL(/\/coffee/);

    const after = (await mockState<AuthUser & { id: string }>(request, "auth_users")).find((u) => u.email === NEWCOMER.email);
    expect(after?.user_metadata.onboarding_completed_at).toBeTruthy();
    const prefs = (await mockState<{ user_id: string; active_goals: string[] }>(request, "customer_journey_preferences")).find((p) => p.user_id === after?.id);
    expect(prefs?.active_goals).toEqual(["coffee_services", "purchase_equipment"]);
    const lead = (await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === NEWCOMER.email);
    expect(lead).toHaveLength(1);
    // One replaceable goals line on the existing lead, never a stack of notes.
    expect(lead[0].notes).toContain("Interests: Explore Coffee Services; Purchase Equipment");
    expect(lead[0].notes?.match(/Interests:/g)).toHaveLength(1);
    const welcomes = (await outbox(request)).filter((m) => m.to === NEWCOMER.email && /welcome/i.test(m.subject ?? ""));
    expect(welcomes).toHaveLength(1);
  });

  test("a second registration with the same email creates no second account or lead", async ({ request, blockedRequests: _blocked }) => {
    const who = { first: NEWCOMER.first, last: NEWCOMER.last, email: NEWCOMER.email, intent: "equipment" };
    expect((await registerViaApi(request, who)).status()).toBe(200);
    expect((await registerViaApi(request, who)).status()).toBe(409);
    expect((await mockState<AuthUser>(request, "auth_users")).filter((u) => u.email === NEWCOMER.email)).toHaveLength(1);
    expect((await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === NEWCOMER.email)).toHaveLength(1);
  });

  test("choosing interests or goals never grants access", async ({ request, blockedRequests: _blocked }) => {
    const token = await tokenFor(request, "operator");
    const res = await request.post("/api/account/interests", {
      data: { interests: ["sell_locations", "sell_products", "offer_coffee"] }, headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).roleChanged).toBe(false);
    const goals = await request.post("/api/account/journey", {
      data: { type: "set_goals", goals: ["become_locator", "become_supplier", "coffee_services"], primary: "become_locator" }, headers: { Authorization: `Bearer ${token}` },
    });
    expect(goals.status()).toBe(200);
    const exp = await experience(request, "operator");
    for (const cap of ["locator_tools", "supplier", "coffee_program", "admin", "sales_staff"]) expect(exp.capabilities).not.toContain(cap);
    const profile = (await mockState<{ id: string; role: string }>(request, "profiles")).find((p) => p.id === id("operator"));
    expect(profile?.role).toBe("operator");
  });

  test("an existing customer is not pushed into onboarding and is offered it on their home", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "operator");
    await expect(page).toHaveURL(/\/dashboard$/);
    // S4-01C: journeys are suggested from their own activity; confirming them is optional.
    await expect(page.getByTestId("goals-suggested")).toBeVisible();
    await expect(page.getByRole("link", { name: "Confirm my goals" })).toHaveAttribute("href", "/dashboard/goals");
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
  { key: "newOperator", kind: "operator", testId: "home-new-operator", catalog: /^Smart coolers$/ },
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
    // S4-01C: the guided home leads with it. S4-01D: "Continue where you left off"
    // no longer repeats the item already shown as the next step.
    await expect(page.getByTestId("next-step")).toHaveAttribute("data-kind", "action_required");
    await expect(page.getByTestId("next-step")).toContainText("Smart cooler installation");
    await expect(page.getByTestId("continue").filter({ hasText: "Smart cooler installation" })).toHaveCount(0);
    await page.getByTestId("primary-nav").getByRole("button", { name: "Orders" }).click();
    await expect(page.getByTestId("primary-nav").getByRole("link", { name: /^Purchases/ })).toHaveAttribute("href", "/your-leads");
  });

  // S4-01C superseded the Sprint 2 launch plan with goal journeys; see 20-guided-journeys.spec.ts.
  test("a new operator without goals is invited to choose them, with nothing marked done", async ({ page, blockedRequests: _blocked }) => {
    await signIn(page, "newOperator");
    await expect(page.getByTestId("goals-empty")).toContainText("Let's personalize your experience.");
    await expect(page.getByTestId("next-step")).toHaveAttribute("data-kind", "discover");
    await expect(page.getByTestId("launch-steps")).toHaveCount(0);
    await expect(page.locator('[data-state="completed"]')).toHaveCount(0);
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

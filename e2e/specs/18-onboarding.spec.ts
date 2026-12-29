import { test, expect, signIn, email, id, outbox, mockState, tokenFor, fillSignupContact, fillSignupAddress, MOCK, SIGNUP_CONTACT } from "../support";
import type { APIRequestContext, Page } from "@playwright/test";
import { PASSWORD, MARKETPLACE_IDS } from "../fixtures/personas.mjs";

// S4-01B: one "Let's Get Started" account for everything. The six owner
// scenarios, end to end against the local mock backend: synthetic people,
// captured email, a mocked Google sign-in, nothing leaves this machine.

type Lead = { id: string; email: string; notes: string | null; source: string };
type Profile = { id: string; email: string; full_name: string | null; phone: string | null; address: string | null; city: string | null; state: string | null; zip: string | null };

const MACHINE = MARKETPLACE_IDS.machine;
const DESKTOP = { width: 1440, height: 900 };

async function leadsFor(request: APIRequestContext, address: string): Promise<Lead[]> {
  return (await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === address);
}

/** Steps 1 and 2 of the wizard, then the check-email step. */
async function register(page: Page, who: { first: string; last: string; email: string }) {
  const wizard = page.getByTestId("onboarding-wizard");
  await expect(wizard.getByRole("heading", { name: "Let's Get Started" })).toBeVisible();
  await expect(page.getByTestId("wizard-progress")).toContainText("Step 1 of 3");
  await page.getByLabel("First name").fill(who.first);
  await page.getByLabel("Last name").fill(who.last);
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Phone number").fill(SIGNUP_CONTACT.phone);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(wizard.getByRole("heading", { name: "Tell Us a Little About Yourself" })).toBeFocused();
  await expect(page.getByTestId("wizard-progress")).toContainText("Step 2 of 3");
  await expect(page.getByLabel("Phone number"), "S4-01D: the phone was asked on step 1").toHaveCount(0);
  await fillSignupAddress(page);
  await page.getByRole("button", { name: "Create My Free Account" }).click();
  await expect(page).toHaveURL(/\/check-email/);
  await expect(page.getByTestId("wizard-verify")).toContainText("Check your email");
}

/** Opens the captured verification link, then signs in from the confirmation screen. */
async function verifyAndSignIn(page: Page, request: APIRequestContext, address: string) {
  const mail = (await outbox(request)).find((m) => m.to === address);
  const token = /verify-email\?token=([a-f0-9]+)/.exec(mail?.html ?? "")?.[1];
  expect(token, "verification link").toBeTruthy();
  await page.goto(`/verify-email?token=${token}`);
  const verified = page.getByTestId("wizard-verified");
  await expect(verified).toContainText("Your email is confirmed");
  await verified.getByRole("link", { name: "Sign In" }).click();
  await expect(page.getByRole("heading", { name: "Welcome Back" })).toBeVisible();
  await page.getByPlaceholder("you@example.com").fill(address);
  await page.getByPlaceholder("Enter your password").fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
}

test.describe("S4-01B onboarding scenarios", () => {
  test.use({ viewport: DESKTOP });

  test("1. financing: register, come back to a prefilled form, leave; an account and lead exist but no application", async ({ page, request, blockedRequests: _blocked }) => {
    const who = { first: "Synthetic", last: "Financer", email: "e2e+financer@example.test" };
    const applicationsBefore = (await mockState(request, "financing_applications")).length;
    await page.goto(`/financing?machine=${MACHINE}`);
    await expect(page).toHaveURL(new RegExp(`/signup\\?intent=financing&next=%2Ffinancing%3Fmachine%3D${MACHINE}$`));
    await expect(page.getByTestId("onboarding-wizard")).toContainText("Create your free account to explore financing options and begin your application.");
    await register(page, who);
    await expect(page.getByTestId("wizard-verify-next")).toHaveText("Then sign in and we'll take you straight to your financing application.");
    expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))).not.toContain(PASSWORD);

    const leads = await leadsFor(request, who.email);
    expect(leads, "registration is one lead").toHaveLength(1);
    expect(leads[0].source).toBe("website_signup");
    expect(leads[0].notes).toContain("Signed up for: Financing (/financing)");
    expect(leads[0].notes).not.toContain(MACHINE);

    await verifyAndSignIn(page, request, who.email);
    await expect(page, "straight back to the form, machine kept, no welcome detour").toHaveURL(`/financing?machine=${MACHINE}`);
    await expect(page.getByLabel("Full Name *")).toHaveValue("Synthetic Financer");
    await expect(page.getByLabel("Email *")).toHaveValue(who.email);
    await expect(page.getByLabel("Phone *")).toHaveValue(SIGNUP_CONTACT.phone);

    await page.goto("/");
    expect(await mockState<{ user_id: string }>(request, "financing_applications"), "account creation is not an application").toHaveLength(applicationsBefore);
    expect(await leadsFor(request, who.email)).toHaveLength(1);
    const profile = (await mockState<Profile>(request, "profiles")).find((p) => p.email === who.email);
    expect(profile).toMatchObject(SIGNUP_CONTACT);
    const user = (await mockState<{ email: string; user_metadata: Record<string, unknown> }>(request, "auth_users")).find((u) => u.email === who.email);
    expect(user?.user_metadata, "the step 1 phone is saved on the account").toMatchObject({ phone: SIGNUP_CONTACT.phone });
  });

  test("2. machine: preview, register, return to the machine, then financing with that machine", async ({ page, request, blockedRequests: _blocked }) => {
    const who = { first: "Synthetic", last: "Buyer", email: "e2e+buyer@example.test" };
    await page.goto("/explore");
    await page.getByTestId("preview-machine").click();
    await expect(page).toHaveURL(new RegExp(`/signup\\?intent=equipment&next=%2Fmachines-for-sale%2F${MACHINE}$`));
    await expect(page.getByTestId("onboarding-wizard")).toHaveAttribute("data-topic", "machines");
    await register(page, who);
    await verifyAndSignIn(page, request, who.email);
    await expect(page).toHaveURL(`/machines-for-sale/${MACHINE}`);

    await page.getByTestId("machine-financing").click();
    await expect(page).toHaveURL(`/financing?machine=${MACHINE}`);
    await expect(page.getByLabel("Email *")).toHaveValue(who.email);
    expect(await leadsFor(request, who.email)).toHaveLength(1);
  });

  test("3. existing customer: signs in from the wizard, reaches the page, no new lead", async ({ page, request, blockedRequests: _blocked }) => {
    const before = (await mockState(request, "sales_leads")).length;
    await page.goto("/routes-for-sale?state=TX");
    await expect(page.getByTestId("onboarding-wizard")).toContainText("explore available vending routes");
    await page.getByTestId("wizard-signin").click();
    await expect(page).toHaveURL("/login?redirect=%2Froutes-for-sale%3Fstate%3DTX");
    await expect(page.getByRole("heading", { name: "Welcome Back" })).toBeVisible();
    await page.getByPlaceholder("you@example.com").fill(email("operator"));
    await page.getByPlaceholder("Enter your password").fill(PASSWORD);
    await page.locator('button[type="submit"]').first().click();
    await expect(page).toHaveURL("/routes-for-sale?state=TX");
    expect((await mockState(request, "sales_leads")).length).toBe(before);

    // Creating an account with that email again points to sign-in, with the destination kept.
    await page.context().clearCookies();
    await page.goto("/signup?intent=financing&next=%2Ffinancing");
    await page.getByLabel("First name").fill("Synthetic");
    await page.getByLabel("Last name").fill("Operator");
    await page.getByLabel("Email").fill(email("operator"));
    await page.getByLabel("Phone number").fill(SIGNUP_CONTACT.phone);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await fillSignupAddress(page);
    await page.getByRole("button", { name: "Create My Free Account" }).click();
    const exists = page.getByRole("alert").filter({ hasText: "An account already exists with this email." });
    await expect(exists).toBeVisible();
    await expect(exists.getByRole("link", { name: "Sign in instead" })).toHaveAttribute("href", "/login?redirect=%2Ffinancing");
    expect((await mockState(request, "sales_leads")).length).toBe(before);
  });

  test("4. business: register, then forms prefilled with location fields kept separate; nothing sent until submitted", async ({ page, request, blockedRequests: _blocked }) => {
    const who = { first: "Synthetic", last: "Owner", email: "e2e+owner@example.test" };
    const requestsBefore = (await mockState(request, "vending_requests")).length;
    await page.goto("/post-request");
    await expect(page.getByTestId("onboarding-wizard")).toContainText("Create your free account to request vending services for your business.");
    await register(page, who);
    await verifyAndSignIn(page, request, who.email);
    await expect(page).toHaveURL("/post-request");

    // The location's address is its own; the personal address is offered, never assumed.
    await expect(page.locator("#address")).toHaveValue("");
    const toggle = page.getByTestId("account-address-toggle");
    await expect(toggle).toContainText("This location is at my account address");
    await expect(toggle.getByRole("checkbox")).not.toBeChecked();
    await toggle.getByRole("checkbox").check();
    await expect(page.locator("#address")).toHaveValue(SIGNUP_CONTACT.address);
    await expect(page.locator("#zip")).toHaveValue(SIGNUP_CONTACT.zip);
    await toggle.getByRole("checkbox").uncheck();
    await expect(page.locator("#address")).toHaveValue("");

    // Location assistance: contact details prefilled, business address separate.
    await page.goto("/request-location");
    await expect(page.getByLabel("Contact Name")).toHaveValue("Synthetic Owner");
    await expect(page.getByLabel("Email")).toHaveValue(who.email);
    await expect(page.getByLabel("Phone Number")).toHaveValue(SIGNUP_CONTACT.phone);
    await expect(page.getByLabel("Full Address")).toHaveValue("");
    await page.getByTestId("account-address-toggle").getByRole("checkbox").check();
    await expect(page.getByLabel("Full Address")).toHaveValue(/1 Synthetic Way, Austin, TX 78701/);

    expect((await mockState(request, "vending_requests")).length, "no request until submitted").toBe(requestsBefore);
    const leads = await leadsFor(request, who.email);
    expect(leads.map((l) => l.source), "only the registration lead").toEqual(["website_signup"]);
  });

  test("5. Google (mocked): provider details reused, contact step, back to the destination, no duplicates", async ({ page, request, blockedRequests: _blocked }) => {
    const address = "e2e+google@example.test";
    const created = await request.post(`${MOCK}/auth/v1/admin/users`, { data: { email: address, user_metadata: { full_name: "Gia Google" } } });
    const user = await created.json();
    await request.put(`${MOCK}/auth/v1/admin/users/${user.id}`, { data: { app_metadata: { provider: "google", providers: ["google"] }, email_confirm: true } });
    const tokens = await (await request.post(`${MOCK}/auth/v1/token?grant_type=password`, { data: { email: address, password: PASSWORD } })).json();

    // The provider's consent screen is replaced by an immediate redirect back with a session.
    await page.route(`${MOCK}/auth/v1/authorize**`, async (route) => {
      const back = new URL(new URL(route.request().url()).searchParams.get("redirect_to") ?? "/auth/callback");
      const target = `${new URL(page.url()).origin}${back.pathname}${back.search}#access_token=${tokens.access_token}&refresh_token=${tokens.refresh_token}&token_type=bearer&expires_in=3600`;
      await route.fulfill({ status: 302, headers: { location: target } });
    });

    await page.goto(`/financing?machine=${MACHINE}&rep=Jane%20Rep`);
    await expect(page.getByTestId("onboarding-wizard")).toHaveAttribute("data-topic", "financing");
    await page.getByRole("button", { name: /Google/ }).click();

    const step = page.getByTestId("oauth-contact");
    await expect(step.getByRole("heading", { name: "Tell Us a Little About Yourself" })).toBeVisible();
    await expect(step).toContainText(`Signed in as ${address}`);
    await fillSignupContact(page);
    await page.getByRole("button", { name: "Complete My Account" }).click();
    await expect(page).toHaveURL(new RegExp(`/financing\\?machine=${MACHINE}&rep=Jane(%20|\\+)Rep$`), { timeout: 15_000 });
    await expect(page.getByLabel("Full Name *")).toHaveValue("Gia Google");

    const profile = (await mockState<Profile & { referring_sales_rep_name: string | null }>(request, "profiles")).find((p) => p.id === user.id);
    expect(profile).toMatchObject({ ...SIGNUP_CONTACT, referring_sales_rep_name: "Jane Rep" });
    let leads = await leadsFor(request, address);
    expect(leads).toHaveLength(1);
    expect(leads[0].notes).toContain("Registered via google");
    expect(leads[0].notes).toContain("Signed up for: Financing (/financing)");
    expect(leads[0].notes).toContain("Sales rep credit: Jane Rep");

    // Signing in with Google again goes straight through: no contact step, no second lead.
    await page.goto(`/auth/callback#access_token=${tokens.access_token}&refresh_token=${tokens.refresh_token}&token_type=bearer&expires_in=3600`);
    await expect(page).toHaveURL(/\/(dashboard|welcome)/, { timeout: 15_000 });
    await expect(page.getByTestId("oauth-contact")).toHaveCount(0);
    leads = await leadsFor(request, address);
    expect(leads).toHaveLength(1);
    expect((await mockState<{ email: string }>(request, "auth_users")).filter((u) => u.email === address)).toHaveLength(1);
  });

  test("6. restricted: direct visits are gated, anonymous APIs refused, signed and invitation links still open", async ({ page, request, blockedRequests: _blocked }) => {
    const applicationsBefore = (await mockState(request, "financing_applications")).length;
    for (const path of ["/financing", "/request-location", `/machines-for-sale/${MACHINE}`, "/routes-for-sale", "/browse-requests", "/post-request", "/placement", "/coffee/apply", "/website-services"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      expect(new URL(res.headers().location, "http://x").pathname, path).toBe("/signup");
    }
    const fin = await request.post("/api/financing", { data: { full_name: "Anon", email: "e2e+anon@example.test", phone: "512-555-0100", agreed_provide_docs: true, agreed_accurate_info: true } });
    expect(fin.status()).toBe(401);
    const loc = await request.post("/api/request-location", { data: { business_name: "Anon Cafe", contact_name: "Anon", phone: "512-555-0100", email: "e2e+anon@example.test", address: "1 Way", state: "TX", zip_code: "78701", machine_count: 1, machine_type: "Combo" } });
    expect(loc.status()).toBe(401);
    expect((await request.post("/api/requests", { data: { title: "Anon" } })).status()).toBe(401);
    expect(await mockState(request, "financing_applications")).toHaveLength(applicationsBefore);
    expect(await leadsFor(request, "e2e+anon@example.test")).toHaveLength(0);

    // Public information stays public; emailed and token links keep working.
    for (const path of ["/", "/how-it-works", "/services/financing", "/services/location-services", "/explore", "/smart-coolers", "/locators", "/financing/complete-application?ref=synthetic", "/forgot-password", "/reset-password"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBeLessThan(300);
    }
    await page.goto("/join?next=%2Fdashboard");
    await expect(page).toHaveURL(/\/signup/);

    // A signed-in member reaches the gated form and the API accepts them.
    await signIn(page, "operator", "/request-location");
    await expect(page).toHaveURL("/request-location");
    const token = await tokenFor(request, "operator");
    const ok = await request.post("/api/request-location", {
      headers: { Authorization: `Bearer ${token}` },
      data: { business_name: "Member Cafe", contact_name: "Synthetic Operator", phone: "512-555-0101", email: email("operator"), address: "2 Way", state: "TX", zip_code: "78701", machine_count: 1, machine_type: "Combo" },
    });
    expect(ok.status(), await ok.text()).toBe(200);
    const wf = (await mockState<{ workflow_type: string; customer_id: string | null }>(request, "workflows")).find((w) => w.workflow_type === "location_services");
    expect(wf?.customer_id, "the request belongs to the signed-in member").toBe(id("operator"));
  });
});

// Every width the brief lists: no sideways scrolling, real touch targets.
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1440];

test.describe("wizard layout", () => {
  for (const width of WIDTHS) {
    test(`fits ${width}px without sideways scrolling`, async ({ page, blockedRequests: _blocked }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/signup?intent=financing&next=%2Ffinancing");
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await expect(page.getByTestId("onboarding-wizard")).toBeVisible();
      expect(await overflow(), "step 1").toBeLessThanOrEqual(0);
      for (const name of ["Continue", "Continue with Google"]) {
        const b = await page.getByRole("button", { name, exact: true }).boundingBox();
        expect(b && b.height, `${name} touch target`).toBeGreaterThanOrEqual(44);
      }
      await page.getByLabel("First name").fill("Synthetic");
      await page.getByLabel("Last name").fill("Width");
      await page.getByLabel("Email").fill("e2e+width@example.test");
      await page.getByLabel("Phone number").fill(SIGNUP_CONTACT.phone);
      await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByLabel("ZIP code")).toBeVisible();
      expect(await overflow(), "step 2").toBeLessThanOrEqual(0);
      for (const name of ["Back", "Create My Free Account"]) {
        const b = await page.getByRole("button", { name, exact: true }).boundingBox();
        expect(b && b.height, `${name} touch target`).toBeGreaterThanOrEqual(44);
      }
    });
  }

  test("step 1 reports every problem accessibly and focuses the first one", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const first = page.getByLabel("First name");
    await expect(first).toBeFocused();
    await expect(first).toHaveAttribute("aria-invalid", "true");
    await expect(first).toHaveAccessibleDescription(/Please enter your first name/);
    await page.getByLabel("First name").fill("Synthetic");
    await expect(first, "a message clears once the field is edited").not.toHaveAttribute("aria-invalid", "true");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByLabel("Last name")).toBeFocused();
    await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Email")).toHaveAccessibleDescription(/Please enter a valid email address/);
    await expect(page.getByLabel("Phone number")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Phone number")).toHaveAccessibleDescription(/Enter a 10-digit phone number/);
    await expect(page.getByLabel("Phone number")).toHaveAttribute("type", "tel");
    await page.getByLabel("Password", { exact: true }).fill("short");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("Email")).toHaveAttribute("type", "email");
    await expect(page.getByRole("heading", { name: "Tell Us a Little About Yourself" })).toHaveCount(0);
  });

  test("going back keeps step 1 answers but never the password in storage", async ({ page, blockedRequests: _blocked }) => {
    await page.goto("/signup?intent=coffee");
    await page.getByLabel("First name").fill("Synthetic");
    await page.getByLabel("Last name").fill("Back");
    await page.getByLabel("Email").fill("e2e+back@example.test");
    await page.getByLabel("Phone number").fill(SIGNUP_CONTACT.phone);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByLabel("First name")).toHaveValue("Synthetic");
    await expect(page.getByLabel("Phone number")).toHaveValue(SIGNUP_CONTACT.phone);
    await expect(page.getByRole("heading", { name: "Let's Get Started" })).toBeFocused();
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }) + document.cookie + location.href);
    expect(stored).not.toContain(PASSWORD);
  });
});

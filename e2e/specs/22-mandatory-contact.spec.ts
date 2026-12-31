import fs from "node:fs";
import path from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";
import {
  test, expect, signIn, email, id, mockState, outbox, completeStepOne, nextProviderIdentity,
  MOCK, MS_CONSUMER_TENANT, STORED_CONTACT, STORED_PHONE, SIGNUP_CONTACT,
} from "../support";
import { PASSWORD, MARKETPLACE_IDS } from "../fixtures/personas.mjs";

// S4-01E: no standard customer account exists without its name, phone and
// complete address. Synthetic people only; the providers are the local
// mock's OpenID stand-ins; nothing leaves this machine.

type Lead = { id: string; email: string; phone: string | null; address: string | null; notes: string | null; source: string; assigned_to?: string | null };
type Profile = { id: string; email: string; full_name: string | null; phone: string | null; address: string | null; city: string | null; state: string | null; zip: string | null };
type AuthUser = { id: string; email: string; email_confirmed_at: string | null; app_metadata?: Record<string, unknown> };
type Pending = { status: string; user_id: string | null; phone: string };

const DESKTOP = { width: 1440, height: 900 };
const MACHINE = MARKETPLACE_IDS.machine;
const PROVIDERS = [
  { id: "google", label: "Google", identity: { email_verified: true } },
  { id: "yahoo", label: "Yahoo", identity: { email_verified: true } },
  { id: "microsoft", label: "Microsoft", identity: { tid: MS_CONSUMER_TENANT } },
] as const;

async function users(request: APIRequestContext, address: string) {
  return (await mockState<AuthUser>(request, "auth_users")).filter((u) => u.email === address);
}
async function profileOf(request: APIRequestContext, address: string) {
  return (await mockState<Profile>(request, "profiles")).find((p) => p.email === address) ?? null;
}
async function leadsOf(request: APIRequestContext, address: string) {
  return (await mockState<Lead>(request, "sales_leads")).filter((l) => l.email?.toLowerCase() === address);
}

const isComplete = (p: Profile | null) => [p?.full_name, p?.phone, p?.address, p?.city, p?.state, p?.zip].every(Boolean);

/** One row of the timing evidence: what exists at this moment for the address. */
async function snapshot(request: APIRequestContext, address: string) {
  const profile = await profileOf(request, address);
  const pending = await mockState<Pending>(request, "pending_registrations");
  return {
    authIdentity: (await users(request, address)).length > 0,
    contactStored: pending.some((p) => p.phone === STORED_PHONE) || Boolean(profile?.phone),
    profileComplete: isComplete(profile),
    crmPhone: (await leadsOf(request, address)).some((l) => l.phone === STORED_PHONE),
  };
}

const TIMING: Record<string, Record<string, Awaited<ReturnType<typeof snapshot>>>> = {};
function recordTiming(method: string, stage: string, row: Awaited<ReturnType<typeof snapshot>>) {
  TIMING[method] = { ...(TIMING[method] ?? {}), [stage]: row };
  const out = path.join(process.cwd(), "e2e/results/s4-01e-timing.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(TIMING, null, 2));
}

/**
 * "You're All Set!" never waits, so the page reports it the moment it renders,
 * and the evidence snapshot is taken at that moment.
 */
async function watchAllSet(page: Page, onSeen: (text: string) => Promise<void>) {
  await page.exposeFunction("__vcAllSet", onSeen);
  await page.addInitScript(() => {
    const report = () => {
      const el = document.querySelector('[data-testid="wizard-all-set"]') as HTMLElement | null;
      if (!el) return false;
      (window as unknown as { __vcAllSet: (t: string) => void }).__vcAllSet(el.innerText);
      return true;
    };
    const observer = new MutationObserver(() => { if (report()) observer.disconnect(); });
    document.addEventListener("DOMContentLoaded", () => observer.observe(document.body, { childList: true, subtree: true }));
  });
}

test.describe("registration by each method", () => {
  test.use({ viewport: DESKTOP });

  for (const p of PROVIDERS) {
    test(`${p.label}: contact first, account created with it on return, original destination`, async ({ page, request, blockedRequests: _blocked }) => {
      const address = `e2e+${p.id}-new@example.test`;
      await nextProviderIdentity(request, { sub: `${p.id}-sub-new`, email: address, name: `${p.label} Provider Name`, ...p.identity });
      await page.goto(`/financing?machine=${MACHINE}`);
      await expect(page).toHaveURL(/\/signup\?intent=financing&next=/);
      recordTiming(p.label, "1. before Step 1", await snapshot(request, address));
      await completeStepOne(page, { first: "Synthetic", last: p.label });
      recordTiming(p.label, "2. after Step 1", await snapshot(request, address));
      expect(await users(request, address), "no account after Step 1").toHaveLength(0);
      expect(await leadsOf(request, address), "Step 1 alone sends no lead").toHaveLength(0);
      expect((await outbox(request)).filter((m) => m.to === address), "Step 1 alone sends nothing").toHaveLength(0);

      const seen: string[] = [];
      await watchAllSet(page, async (text) => {
        seen.push(text);
        recordTiming(p.label, "3. account created (provider return)", await snapshot(request, address));
      });
      await page.getByTestId(`signup-with-${p.id}`).click();
      await expect(page).toHaveURL(`/financing?machine=${MACHINE}`, { timeout: 15_000 });
      await expect.poll(() => seen.length, { message: "You're All Set! was shown on the way" }).toBe(1);
      expect(seen[0]).toContain("You're All Set!");
      expect(seen[0]).toContain("Let's continue your financing application.");
      expect(seen[0].toLowerCase()).toContain("account created");
      await expect(page.getByLabel("Full Name *"), "Step 1 name, not the provider's").toHaveValue(`Synthetic ${p.label}`);
      await expect(page.getByLabel("Phone *")).toHaveValue(STORED_PHONE);

      const created = await users(request, address);
      expect(created).toHaveLength(1);
      expect(await profileOf(request, address)).toMatchObject({ ...STORED_CONTACT, full_name: `Synthetic ${p.label}` });
      const leads = await leadsOf(request, address);
      expect(leads).toHaveLength(1);
      expect(leads[0]).toMatchObject({ phone: STORED_PHONE, address: SIGNUP_CONTACT.address });
      expect(leads[0].notes).toContain(`Registered via ${p.id}`);
      const pending = await mockState<Pending>(request, "pending_registrations");
      expect(pending.filter((r) => r.status === "completed").map((r) => r.user_id), "the registration is used once, for this account").toEqual([created[0].id]);
      const browser = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }) + document.cookie + location.href);
      for (const value of ["555-0142", SIGNUP_CONTACT.address]) expect(browser).not.toContain(value);
    });
  }

  test("Email: contact first, the account is created with it before verification", async ({ page, request, blockedRequests: _blocked }) => {
    const address = "e2e+email-new@example.test";
    await page.goto(`/signup?intent=financing&next=${encodeURIComponent(`/financing?machine=${MACHINE}`)}`);
    recordTiming("Email", "1. before Step 1", await snapshot(request, address));
    await completeStepOne(page, { first: "Synthetic", last: "Email" });
    recordTiming("Email", "2. after Step 1", await snapshot(request, address));
    await page.getByTestId("signup-with-email").click();
    await page.getByLabel("Email").fill(address);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Create My Free Account" }).click();
    await expect(page).toHaveURL(/\/check-email\?next=/);
    recordTiming("Email", "3. account created (before email verification)", await snapshot(request, address));
    const [u] = await users(request, address);
    expect(u.email_confirmed_at, "email verification is still required").toBeNull();
    expect(await profileOf(request, address)).toMatchObject(STORED_CONTACT);
    expect(await leadsOf(request, address)).toHaveLength(1);
    const token = /verify-email\?token=([a-f0-9]+)/.exec((await outbox(request)).find((m) => m.to === address)?.html ?? "")?.[1];
    expect(token, "verification email").toBeTruthy();
    await page.goto(`/verify-email?token=${token}`);
    await page.getByTestId("wizard-verified").getByRole("link", { name: "Sign In" }).click();
    await page.getByPlaceholder("you@example.com").fill(address);
    await page.getByPlaceholder("Enter your password").fill(PASSWORD);
    await page.locator('button[type="submit"]').first().click();
    await expect(page).toHaveURL(`/financing?machine=${MACHINE}`);
    recordTiming("Email", "4. after verification and sign-in", await snapshot(request, address));
  });
});

test.describe("sign-in cannot create an account", () => {
  test.use({ viewport: DESKTOP });

  for (const p of [{ id: "google", label: "Google" }, { id: "microsoft", label: "Microsoft" }] as const) {
    test(`first-time ${p.label} sign-in creates nothing and goes to Step 1 with the destination`, async ({ page, request, blockedRequests: _blocked }) => {
      const address = `e2e+${p.id}-stranger@example.test`;
      await nextProviderIdentity(request, { email: address, email_verified: true, tid: MS_CONSUMER_TENANT });
      await page.goto("/login?redirect=%2Ffinancing");
      await page.getByRole("button", { name: `Continue with ${p.label}` }).click();
      await expect(page).toHaveURL("/signup?notice=no-account&next=%2Ffinancing", { timeout: 15_000 });
      await expect(page.locator("main").getByRole("alert")).toContainText("Let's create your account first.");
      await expect(page.getByRole("heading", { name: "Let's Get Started" })).toBeVisible();
      expect(await users(request, address)).toHaveLength(0);
      expect(await leadsOf(request, address)).toHaveLength(0);
    });
  }

  test("first-time Yahoo sign-in creates nothing and goes to Step 1 with the destination", async ({ page, request, blockedRequests: _blocked }) => {
    const address = "e2e+yahoo-stranger@example.test";
    await nextProviderIdentity(request, { email: address, email_verified: true });
    await page.goto("/login?redirect=%2Fbrowse-requests");
    await page.getByRole("button", { name: "Continue with Yahoo" }).click();
    await expect(page).toHaveURL("/signup?notice=no-account&next=%2Fbrowse-requests", { timeout: 15_000 });
    await expect(page.locator("main").getByRole("alert")).toContainText("Let's create your account first.");
    expect(await users(request, address)).toHaveLength(0);
  });

  test("the sign-in answer is the same whether or not an email has an account (no enumeration)", async ({ page, request, blockedRequests: _blocked }) => {
    await page.goto("/login");
    for (const address of [email("operator"), "e2e+nobody@example.test"]) {
      await page.getByPlaceholder("you@example.com").fill(address);
      await page.getByPlaceholder("Enter your password").fill("Wrong-Password-1!");
      await page.locator('button[type="submit"]').first().click();
      await expect(page.getByText("Invalid login credentials")).toBeVisible();
    }
    expect(await users(request, "e2e+nobody@example.test")).toHaveLength(0);
  });

  test("an existing complete customer signs in with Google normally (same account, no extra steps)", async ({ page, request, blockedRequests: _blocked }) => {
    await nextProviderIdentity(request, { email: email("operator"), email_verified: true });
    await page.goto("/login?redirect=%2Fdashboard");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 });
    await expect(page.getByTestId("personal-home")).toBeVisible();
    expect(await users(request, email("operator"))).toHaveLength(1);
  });

  test("an unverified provider email never signs in to an existing account", async ({ page, request, blockedRequests: _blocked }) => {
    await nextProviderIdentity(request, { email: email("operator"), email_verified: false });
    await page.goto("/login?redirect=%2Fdashboard");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page).toHaveURL(/\/signup\?notice=no-account/, { timeout: 15_000 });
    expect(await users(request, email("operator"))).toHaveLength(1);
  });
});

test.describe("registration pathways that skip Step 1 are refused", () => {
  test("creating an email account without Step 1", async ({ request, blockedRequests: _blocked }) => {
    const res = await request.post("/api/auth/signup-email", { data: { email: "e2e+direct@example.test", password: PASSWORD } });
    expect(res.status()).toBe(410);
    expect((await res.json()).code).toBe("REGISTRATION_EXPIRED");
    expect(await users(request, "e2e+direct@example.test")).toHaveLength(0);
  });

  test("Step 1 without a phone number or address", async ({ request, blockedRequests: _blocked }) => {
    const res = await request.post("/api/registration", { data: { first_name: "Synthetic", last_name: "Partial", phone: "  ", address: "", city: "Austin", state: "TX", zip: "78701" } });
    expect(res.status()).toBe(400);
    expect((await res.json()).issues.map((i: { field: string }) => i.field)).toEqual(["phone", "address"]);
    expect(await mockState(request, "pending_registrations")).toHaveLength(0);
  });

  test("starting a provider registration without Step 1", async ({ request, blockedRequests: _blocked }) => {
    for (const p of PROVIDERS) {
      const res = await request.get(`/api/auth/${p.id}?mode=register&next=%2Ffinancing`, { maxRedirects: 0 });
      expect(res.status(), p.id).toBe(303);
      expect(res.headers().location, p.id).toContain("/signup?notice=expired&next=%2Ffinancing");
    }
  });

  test("a provider callback without this browser's flow", async ({ request, blockedRequests: _blocked }) => {
    await nextProviderIdentity(request, { email: "e2e+forged@example.test", email_verified: true });
    for (const p of PROVIDERS) {
      const res = await request.get(`/api/auth/${p.id}/callback?code=forged&state=forged`, { maxRedirects: 0 });
      expect(res.status(), p.id).toBe(303);
      expect(new URL(res.headers().location).pathname, p.id).toBe("/login");
    }
    expect(await users(request, "e2e+forged@example.test")).toHaveLength(0);
  });

  test("another browser cannot read or use this browser's Step 1", async ({ request, playwright, blockedRequests: _blocked }) => {
    await request.post("/api/registration", { data: { first_name: "Synthetic", last_name: "Owner", phone: SIGNUP_CONTACT.phone, address: SIGNUP_CONTACT.address, city: "Austin", state: "TX", zip: "78701" } });
    expect((await (await request.get("/api/registration")).json()).state).toBe("pending");
    const other = await playwright.request.newContext({ baseURL: "http://127.0.0.1:3100" });
    const peek = await (await other.get("/api/registration")).json();
    expect(peek).toEqual({ state: "none" });
    expect((await other.post("/api/auth/signup-email", { data: { email: "e2e+thief@example.test", password: PASSWORD } })).status()).toBe(410);
    await other.dispose();
  });

  test("a Microsoft work account without a verified email is refused, keeping Step 1", async ({ page, request, blockedRequests: _blocked }) => {
    const address = "e2e+work@example.test";
    await nextProviderIdentity(request, { email: address, tid: "00000000-0000-4000-8000-00000000abcd" });
    await page.goto("/signup?next=%2Fdashboard");
    await completeStepOne(page, { first: "Synthetic", last: "Work" });
    await page.getByTestId("signup-with-microsoft").click();
    await expect(page.locator("main").getByRole("alert")).toContainText("We couldn't confirm a verified email address", { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Create Your Free Account" })).toBeVisible();
    await expect(page.getByTestId("wizard-contact-summary")).toContainText("Synthetic Work");
    expect(await users(request, address)).toHaveLength(0);
  });
});

test.describe("abandoned and interrupted registration", () => {
  test.use({ viewport: DESKTOP });

  test("leaving after Step 1 creates no account, lead or message; the details expire", async ({ page, request, blockedRequests: _blocked }) => {
    await page.goto("/signup?intent=coffee");
    await completeStepOne(page, { first: "Synthetic", last: "Leaver" });
    await page.goto("/");
    const leads = await mockState<Lead>(request, "sales_leads");
    expect(leads.filter((x) => x.email?.includes("leaver"))).toHaveLength(0);
    expect((await outbox(request)).length).toBe(0);
    const [row] = await mockState<Pending & { expires_at: string }>(request, "pending_registrations");
    expect(row.status).toBe("pending");
    const minutes = (Date.parse(row.expires_at) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(50);
    expect(minutes).toBeLessThanOrEqual(60);
  });

  test("cancelling at the provider returns to Step 2 with the details kept; retrying works", async ({ page, request, blockedRequests: _blocked }) => {
    const address = "e2e+retry@example.test";
    await page.goto(`/signup?intent=equipment&next=${encodeURIComponent(`/machines-for-sale/${MACHINE}`)}`);
    await completeStepOne(page, { first: "Synthetic", last: "Retry" });
    await nextProviderIdentity(request, { cancel: true });
    await page.getByTestId("signup-with-google").click();
    await expect(page.locator("main").getByRole("alert")).toContainText("Sign-in was cancelled", { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Create Your Free Account" })).toBeVisible();
    await expect(page.getByTestId("wizard-contact-summary")).toContainText("Synthetic Retry");
    expect(await users(request, address)).toHaveLength(0);

    // A reload on Step 2 keeps it (the details are on the server, not in the page).
    await page.reload();
    await expect(page.getByRole("heading", { name: "Create Your Free Account" })).toBeVisible();
    await nextProviderIdentity(request, { email: address, email_verified: true });
    await page.getByTestId("signup-with-google").click();
    await expect(page).toHaveURL(`/machines-for-sale/${MACHINE}`, { timeout: 15_000 });
    expect(await users(request, address)).toHaveLength(1);
    expect(await leadsOf(request, address)).toHaveLength(1);
  });

  test("an expired Step 1 asks for the details again", async ({ page, request, blockedRequests: _blocked }) => {
    await page.goto("/signup");
    await completeStepOne(page, { first: "Synthetic", last: "Late" });
    await request.patch(`${MOCK}/rest/v1/pending_registrations?status=eq.pending`, { data: { expires_at: "2026-01-01T00:00:00.000Z" } });
    await page.getByTestId("signup-with-email").click();
    await page.getByLabel("Email").fill("e2e+late@example.test");
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Create My Free Account" }).click();
    await expect(page.getByRole("heading", { name: "Let's Get Started" })).toBeVisible();
    await expect(page.locator("main").getByRole("alert")).toContainText("Your registration session has expired. Please enter your information again.");
    expect(await users(request, "e2e+late@example.test")).toHaveLength(0);
  });
});

test.describe("existing accounts without contact details", () => {
  test.use({ viewport: DESKTOP });

  async function signInWithGoogle(page: Page, request: APIRequestContext, redirect: string) {
    await nextProviderIdentity(request, { email: email("legacyIncomplete"), email_verified: true });
    await page.goto(`/login?redirect=${encodeURIComponent(redirect)}`);
    await page.getByRole("button", { name: "Continue with Google" }).click();
  }

  test("an older Google account completes its details before protected pages and APIs, then returns", async ({ page, request, blockedRequests: _blocked }) => {
    const address = email("legacyIncomplete");
    await request.post(`${MOCK}/rest/v1/sales_leads`, {
      data: { id: "10000000-0000-4000-8000-0000000000e1", email: address, business_name: "Legacy Customer", contact_name: "Legacy Customer", phone: null, status: "contacted", assigned_to: id("salesRep"), owner_id: id("salesRep"), notes: "Called once." },
    });
    await signInWithGoogle(page, request, "/financing");
    await expect(page).toHaveURL("/complete-account?next=%2Ffinancing", { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Complete Your Account" })).toBeVisible();
    await expect(page.getByText("Please confirm your contact information to continue using Vending Connector.")).toBeVisible();
    await expect(page.getByLabel("First Name")).toHaveValue("Legacy");
    await expect(page.getByLabel("Last Name")).toHaveValue("Customer");
    await expect(page.getByRole("link", { name: /skip/i })).toHaveCount(0);

    // Refresh, other protected pages and APIs: still held.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Complete Your Account" })).toBeVisible();
    for (const p of ["/dashboard", "/routes-for-sale", "/browse-requests", "/post-request", "/coffee/apply"]) {
      await page.goto(p);
      await expect(page, p).toHaveURL(new RegExp(`/complete-account\\?next=${encodeURIComponent(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    }
    const api = await page.request.post("/api/request-location", { data: { business_name: "Held Cafe", contact_name: "Legacy", phone: "512-555-0101", email: address, address: "2 Way", state: "TX", zip_code: "78701", machine_count: 1, machine_type: "Combo" } });
    expect(api.status()).toBe(403);
    expect((await api.json()).code).toBe("CONTACT_REQUIRED");
    const applications = await mockState<{ user_id: string }>(request, "financing_applications");
    expect(applications.filter((x) => x.user_id === id("legacyIncomplete"))).toHaveLength(0);

    // Signing out and back in does not get around it.
    await page.getByTestId("complete-account-signout").click();
    await expect(page).toHaveURL(/\/login/);
    await signInWithGoogle(page, request, "/financing");
    await expect(page).toHaveURL("/complete-account?next=%2Ffinancing", { timeout: 15_000 });

    // Saving returns to the destination; the profile and the existing lead are completed.
    await page.getByRole("button", { name: "Save and Continue" }).click();
    await expect(page.getByLabel("Phone Number")).toHaveAccessibleDescription("Please enter your phone number.");
    await page.getByLabel("Phone Number").fill(SIGNUP_CONTACT.phone);
    await page.getByLabel("Street Address").fill(SIGNUP_CONTACT.address);
    await page.getByLabel("City").fill(SIGNUP_CONTACT.city);
    await page.getByLabel("State").selectOption(SIGNUP_CONTACT.state);
    await page.getByLabel("ZIP Code").fill(SIGNUP_CONTACT.zip);
    await page.getByRole("button", { name: "Save and Continue" }).click();
    await expect(page).toHaveURL("/financing");
    expect(await profileOf(request, address)).toMatchObject({ ...STORED_CONTACT, full_name: "Legacy Customer" });
    const leads = await leadsOf(request, address);
    expect(leads, "the existing lead is completed, not duplicated").toHaveLength(1);
    expect(leads[0]).toMatchObject({ id: "10000000-0000-4000-8000-0000000000e1", phone: STORED_PHONE, address: SIGNUP_CONTACT.address, status: "contacted", assigned_to: id("salesRep"), notes: "Called once." });
    expect(await users(request, address), "same account").toHaveLength(1);
    await page.goto("/dashboard");
    await expect(page).toHaveURL("/dashboard");
  });

  test("staff and partner accounts are never held, whatever their profile", async ({ page, request, blockedRequests: _blocked }) => {
    for (const key of ["admin", "salesRep"] as const) {
      await request.patch(`${MOCK}/rest/v1/profiles?id=eq.${id(key)}`, { data: { phone: "", address: "" } });
    }
    await signIn(page, "admin", "/admin");
    await expect(page).not.toHaveURL(/complete-account/);
    await page.context().clearCookies();
    await signIn(page, "salesRep", "/dashboard");
    await expect(page).not.toHaveURL(/complete-account/);
  });
});

test.describe("CRM", () => {
  test("a CRM failure keeps the account, then the lead is written once on the next visit", async ({ page, request, blockedRequests: _blocked }) => {
    const address = "e2e+crmfail@example.test";
    await request.post(`${MOCK}/__mock/fail?table=sales_leads&on=1`);
    await nextProviderIdentity(request, { email: address, email_verified: true });
    await page.goto("/signup?next=%2Fdashboard");
    await completeStepOne(page, { first: "Synthetic", last: "Retry" });
    await page.getByTestId("signup-with-google").click();
    await expect(page, "a new account with no specific destination starts onboarding").toHaveURL(/\/welcome/, { timeout: 15_000 });
    const [u] = await users(request, address);
    expect(u.app_metadata?.crm_sync_pending, "the failure is recorded for a retry").toBeTruthy();
    expect(await leadsOf(request, address)).toHaveLength(0);
    expect(await profileOf(request, address)).toMatchObject(STORED_CONTACT);

    await request.post(`${MOCK}/__mock/fail?table=sales_leads&on=0`);
    await page.reload();
    await expect.poll(async () => (await leadsOf(request, address)).length).toBe(1);
    expect((await leadsOf(request, address))[0]).toMatchObject({ phone: STORED_PHONE, address: SIGNUP_CONTACT.address });
    await expect.poll(async () => (await users(request, address))[0].app_metadata?.crm_sync_pending ?? null).toBeNull();
    await page.reload();
    expect(await leadsOf(request, address), "no duplicate on later visits").toHaveLength(1);
    const welcomes = (await outbox(request)).filter((m) => m.to === address && /welcome/i.test(m.subject ?? ""));
    expect(welcomes.length).toBeLessThanOrEqual(1);
  });

  test("registering with an email that is already a lead fills its phone without a second lead", async ({ page, request, blockedRequests: _blocked }) => {
    const address = "e2e+knownlead@example.test";
    await request.post(`${MOCK}/rest/v1/sales_leads`, { data: { id: "10000000-0000-4000-8000-0000000000e2", email: address, business_name: "Known Prospect", phone: null, status: "new", assigned_to: id("salesRep") } });
    await nextProviderIdentity(request, { email: address, email_verified: true });
    await page.goto("/signup?next=%2Fdashboard");
    await completeStepOne(page, { first: "Known", last: "Prospect" });
    await page.getByTestId("signup-with-google").click();
    await expect(page).toHaveURL(/\/welcome/, { timeout: 15_000 });
    const leads = await leadsOf(request, address);
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ id: "10000000-0000-4000-8000-0000000000e2", phone: STORED_PHONE, assigned_to: id("salesRep") });
  });
});

// §19: the destination survives registration from every entry point.
const ORIGINS = [
  { name: "financing", path: "/financing" },
  { name: "machine", path: `/machines-for-sale/${MACHINE}` },
  { name: "machine financing", path: `/financing?machine=${MACHINE}` },
  { name: "location marketplace", path: "/browse-requests?state=TX" },
  { name: "routes listing", path: "/routes-for-sale" },
  { name: "location services", path: "/request-location" },
  { name: "vending request", path: "/post-request" },
  { name: "locator", path: "/placement" },
  { name: "coffee", path: "/coffee/apply" },
] as const;

test.describe("destination recovery", () => {
  test.use({ viewport: DESKTOP });
  for (const [i, o] of ORIGINS.entries()) {
    test(`registering from ${o.name} returns to ${o.path}`, async ({ page, request, blockedRequests: _blocked }) => {
      const address = `e2e+origin${i}@example.test`;
      await nextProviderIdentity(request, { email: address, email_verified: true });
      await page.goto(o.path);
      await expect(page).toHaveURL(/\/signup\?/);
      await completeStepOne(page, { first: "Synthetic", last: "Origin" });
      await page.getByTestId("signup-with-google").click();
      await expect(page).toHaveURL(o.path, { timeout: 15_000 });
    });
  }

  test("general registration goes to the dashboard", async ({ page, request, blockedRequests: _blocked }) => {
    await nextProviderIdentity(request, { email: "e2e+general@example.test", email_verified: true });
    await page.goto("/signup");
    await completeStepOne(page, { first: "Synthetic", last: "General" });
    await page.getByTestId("signup-with-google").click();
    await expect(page).toHaveURL(/\/(dashboard|welcome)/, { timeout: 15_000 });
  });
});

import { test as base, expect, type Page, type APIRequestContext } from "@playwright/test";
import { PASSWORD, personaEmail, personaId } from "./fixtures/personas.mjs";

export const MOCK = "http://127.0.0.1:54399";
export type PersonaKey =
  | "newOperator" | "operator" | "pendingLocator" | "approvedLocator" | "rejectedLocator"
  | "coffeeCustomer" | "supplier" | "salesRep" | "salesLeader" | "admin"
  | "coffeeOperator" | "business" | "approvedSupplier" | "legacyIncomplete";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

/** Every test: fresh synthetic database, and the browser may only reach local hosts. */
export const test = base.extend<{ blockedRequests: string[] }>({
  blockedRequests: async ({ page, request }, provide) => {
    await request.post(`${MOCK}/__mock/reset`);
    const blocked: string[] = [];
    await page.route("**/*", (route) => {
      const host = new URL(route.request().url()).hostname;
      if (LOCAL_HOSTS.has(host)) return route.continue();
      blocked.push(host);
      return route.abort("blockedbyclient");
    });
    await provide(blocked);
  },
});
export { expect };

export function email(key: PersonaKey): string {
  return personaEmail(key);
}
export function id(key: PersonaKey): string {
  return personaId(key);
}

/** Signs in through the real login page, exactly as a person would. */
export async function signIn(page: Page, key: PersonaKey, redirect = "/dashboard"): Promise<void> {
  await page.goto(`/login?redirect=${encodeURIComponent(redirect)}`);
  await page.getByPlaceholder("you@example.com").fill(personaEmail(key));
  await page.getByPlaceholder("Enter your password").fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

/** Access token for API-level checks, issued by the mock auth service. */
export async function tokenFor(request: APIRequestContext, key: PersonaKey): Promise<string> {
  const res = await request.post(`${MOCK}/auth/v1/token?grant_type=password`, {
    data: { email: personaEmail(key), password: PASSWORD },
  });
  const body = await res.json();
  return body.access_token as string;
}

export async function mockState<T = Record<string, unknown>>(request: APIRequestContext, table: string): Promise<T[]> {
  const res = await request.get(`${MOCK}/__mock/state/${table}`);
  return (await res.json()) as T[];
}

export async function outbox(request: APIRequestContext): Promise<Array<{ kind: string; to: string; subject?: string; html?: string }>> {
  const res = await request.get(`${MOCK}/__mock/outbox`);
  return res.json();
}

/** Synthetic contact details for registration Step 1 (and how the server stores the phone). */
export const SIGNUP_CONTACT = { phone: "512-555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" } as const;
export const STORED_PHONE = "(512) 555-0142";
/** The profile columns registration writes, as stored. */
export const STORED_CONTACT = { ...SIGNUP_CONTACT, phone: STORED_PHONE } as const;

export interface Registrant { first: string; last: string; email?: string }

/** S4-01E Step 1 of 2: the seven required fields (no account exists yet). */
export async function fillContactStep(page: Page, who: Registrant): Promise<void> {
  await page.getByLabel("First Name").fill(who.first);
  await page.getByLabel("Last Name").fill(who.last);
  await page.getByLabel("Phone Number").fill(SIGNUP_CONTACT.phone);
  await page.getByLabel("Street Address").fill(SIGNUP_CONTACT.address);
  await page.getByLabel("City").fill(SIGNUP_CONTACT.city);
  await page.getByLabel("State").selectOption(SIGNUP_CONTACT.state);
  await page.getByLabel("ZIP Code").fill(SIGNUP_CONTACT.zip);
}

/** Step 1, then Continue to Step 2 (sign-in method). */
export async function completeStepOne(page: Page, who: Registrant): Promise<void> {
  await expect(page.getByTestId("wizard-progress")).toContainText("Step 1 of 2");
  await fillContactStep(page, who);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Create Your Free Account" })).toBeVisible();
  await expect(page.getByTestId("wizard-progress")).toContainText("Step 2 of 2");
}

/** Both steps with email and password, ending on the check-email screen. */
export async function registerWithEmail(page: Page, who: Registrant & { email: string }): Promise<void> {
  await completeStepOne(page, who);
  await page.getByTestId("signup-with-email").click();
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create My Free Account" }).click();
  await expect(page).toHaveURL(/\/check-email/);
  await expect(page.getByTestId("wizard-verify")).toContainText("Check your email");
}

/** The identity the synthetic provider returns on its next sign-in. */
export async function nextProviderIdentity(request: APIRequestContext, identity: Record<string, unknown>): Promise<void> {
  await request.post(`${MOCK}/__mock/oidc`, { data: identity });
}

/** The Microsoft consumer-account tenant (personal accounts, mailbox-verified). */
export const MS_CONSUMER_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";

/** API-level registration: Step 1 (server-held, cookie-bound), then the email account. */
export async function registerViaApi(
  request: APIRequestContext,
  who: { email: string; role?: string; first?: string; last?: string; phone?: string; next?: string; intent?: string },
  headers: Record<string, string> = {},
) {
  const step1 = await request.post("/api/registration", {
    headers,
    data: {
      first_name: who.first ?? "Synthetic", last_name: who.last ?? "Signup", phone: who.phone ?? SIGNUP_CONTACT.phone,
      address: SIGNUP_CONTACT.address, city: SIGNUP_CONTACT.city, state: SIGNUP_CONTACT.state, zip: SIGNUP_CONTACT.zip,
      role: who.role ?? "operator", intent: who.intent, next: who.next,
    },
  });
  expect(step1.status(), await step1.text()).toBe(200);
  return request.post("/api/auth/signup-email", { data: { email: who.email, password: PASSWORD } });
}

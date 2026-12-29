import { test as base, expect, type Page, type APIRequestContext } from "@playwright/test";
import { PASSWORD, personaEmail, personaId } from "./fixtures/personas.mjs";

export const MOCK = "http://127.0.0.1:54399";
export type PersonaKey =
  | "newOperator" | "operator" | "pendingLocator" | "approvedLocator" | "rejectedLocator"
  | "coffeeCustomer" | "supplier" | "salesRep" | "salesLeader" | "admin"
  | "coffeeOperator" | "business" | "approvedSupplier";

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

/** Synthetic contact details for the signup form's required contact fields. */
export const SIGNUP_CONTACT = { phone: "512-555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" } as const;

/** Phone and address: completing a Google/Microsoft account (it skips wizard step 1). */
export async function fillSignupContact(page: Page): Promise<void> {
  await page.getByLabel("Phone number").fill(SIGNUP_CONTACT.phone);
  await fillSignupAddress(page);
}

/** Wizard step 2 of email signup: the address (S4-01D: the phone is on step 1). */
export async function fillSignupAddress(page: Page): Promise<void> {
  await page.getByLabel("Street address").fill(SIGNUP_CONTACT.address);
  await page.getByLabel("City").fill(SIGNUP_CONTACT.city);
  await page.getByLabel("State").fill(SIGNUP_CONTACT.state);
  await page.getByLabel("ZIP code").fill(SIGNUP_CONTACT.zip);
}

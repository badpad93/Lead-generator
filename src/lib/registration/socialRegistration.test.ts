import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/*
 * S4-01E: server-controlled Google / Microsoft / Yahoo registration and
 * Yahoo sign-in. The provider's token endpoint is stubbed; accounts, the
 * pending registration and the user lookup are mocked. Synthetic data only.
 */
const PENDING = {
  id: "p1", firstName: "Sam", lastName: "Synthetic", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701",
  role: "operator", intent: "financing", next: "/financing?machine=m1", salesRep: null, attribution: null, storefrontSlug: null,
  status: "pending", userId: null, attempts: 0, expiresAt: "2026-12-30T20:00:00Z",
};
const m = vi.hoisted(() => ({
  lookup: { state: "pending" } as Record<string, unknown>,
  existing: null as string | null,
  created: [] as unknown[],
  filled: [] as unknown[],
  secured: [] as string[],
  links: [] as Array<{ email: string; target: string }>,
  createResult: { ok: true, userId: "new-user" } as Record<string, unknown>,
}));
vi.mock("./pendingRegistration", () => ({ REGISTRATION_COOKIE: "vc_reg", lookupPending: vi.fn(async () => m.lookup) }));
vi.mock("./authUsers", () => ({ findAuthUserIdByEmail: vi.fn(async () => m.existing) }));
vi.mock("./accounts", () => ({
  createAccountFromPending: vi.fn(async (a: unknown) => { m.created.push(a); return m.createResult; }),
  applyPendingToExistingAccount: vi.fn(async (...args: unknown[]) => { m.filled.push(args); }),
  secureUnconfirmedAccount: vi.fn(async (id: string) => { m.secured.push(id); }),
  sessionRedirect: vi.fn(async (email: string, target: URL) => { m.links.push({ email, target: target.toString() }); return "https://project.supabase.test/auth/v1/verify?token=t&type=magiclink"; }),
}));

import { decide, finishProviderFlow, startProviderFlow } from "./socialRegistration";

const env = process.env as Record<string, string | undefined>;
const KEYS = ["SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_SIGNIN_CLIENT_ID", "GOOGLE_SIGNIN_CLIENT_SECRET", "MICROSOFT_SIGNIN_CLIENT_ID", "MICROSOFT_SIGNIN_CLIENT_SECRET", "YAHOO_CLIENT_ID", "YAHOO_CLIENT_SECRET", "NEXT_PUBLIC_APP_URL", "AUTH_OIDC_TEST_BASE"];
const saved: Record<string, string | undefined> = {};
const MS_CONSUMER = "9188040d-6c67-4c5b-b112-36a304b66dad";

beforeEach(() => {
  for (const k of KEYS) saved[k] = env[k];
  Object.assign(env, {
    SUPABASE_SERVICE_ROLE_KEY: "unit-test-placeholder", GOOGLE_SIGNIN_CLIENT_ID: "google-client", GOOGLE_SIGNIN_CLIENT_SECRET: "x",
    MICROSOFT_SIGNIN_CLIENT_ID: "ms-client", MICROSOFT_SIGNIN_CLIENT_SECRET: "x", YAHOO_CLIENT_ID: "yahoo-client", YAHOO_CLIENT_SECRET: "x",
    NEXT_PUBLIC_APP_URL: "https://vendingconnector.com",
  });
  delete env.AUTH_OIDC_TEST_BASE;
  m.lookup = { state: "pending", pending: { ...PENDING } };
  m.existing = null;
  m.created = [];
  m.filled = [];
  m.secured = [];
  m.links = [];
  m.createResult = { ok: true, userId: "new-user" };
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete env[k];
    else env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

const at = (path: string, cookies: Record<string, string> = {}) => {
  const r = new NextRequest(`https://vendingconnector.com${path}`);
  for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
  return r;
};

type Provider = "google" | "microsoft" | "yahoo";
const ISSUER: Record<Provider, (c: Record<string, unknown>) => string> = {
  google: () => "https://accounts.google.com",
  microsoft: (c) => `https://login.microsoftonline.com/${c.tid}/v2.0`,
  yahoo: () => "https://api.login.yahoo.com",
};
const VERIFIED: Record<Provider, Record<string, unknown>> = {
  google: { email_verified: true },
  microsoft: { tid: MS_CONSUMER },
  yahoo: { email_verified: true },
};

/** Start a flow, then come back from the provider with an id_token for `email`. */
async function roundTrip(provider: Provider, startQuery: string, email: string, claims: Record<string, unknown> = VERIFIED[provider]) {
  const start = await startProviderFlow(at(`/api/auth/${provider}?${startQuery}`, { vc_reg: "A".repeat(43) }), provider);
  const location = new URL(start.headers.get("location")!);
  const flowCookie = start.cookies.get("vc_oidc")?.value;
  if (!flowCookie) return { start, location, finish: null };
  const full = { ...claims, email };
  const token = { iss: ISSUER[provider](full), aud: `${provider === "microsoft" ? "ms" : provider}-client`, exp: 4_000_000_000, nonce: location.searchParams.get("nonce"), sub: `${provider}-sub`, ...full };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id_token: `e30.${Buffer.from(JSON.stringify(token)).toString("base64url")}.s`, access_token: "at" })));
  const finish = await finishProviderFlow(at(`/api/auth/${provider}/callback?code=c&state=${location.searchParams.get("state")}`, { vc_oidc: flowCookie, vc_reg: "A".repeat(43) }), provider);
  return { start, location, finish };
}

describe("decide()", () => {
  const pending = { state: "pending", pending: PENDING } as never;
  it("login never creates an account", () => {
    expect(decide("login", null, { state: "none" })).toEqual({ kind: "register_first", reason: "no_account" });
    expect(decide("login", "u1", { state: "none" })).toEqual({ kind: "sign_in", userId: "u1", fill: null });
  });
  it("register needs a live Step 1 registration", () => {
    expect(decide("register", null, { state: "none" })).toEqual({ kind: "register_first", reason: "expired" });
    expect(decide("register", null, { state: "expired" })).toEqual({ kind: "register_first", reason: "expired" });
    expect(decide("register", null, pending)).toEqual({ kind: "create", pending: PENDING });
  });
  it("an existing account is signed in and completed, never duplicated", () => {
    expect(decide("register", "u1", pending)).toEqual({ kind: "sign_in", userId: "u1", fill: PENDING });
  });
  it("a replayed completed registration only signs its own account in", () => {
    const done = { state: "completed", pending: { ...PENDING, status: "completed", userId: "u1" } } as never;
    expect(decide("register", "u1", done)).toEqual({ kind: "sign_in", userId: "u1", fill: null });
    expect(decide("register", "u2", done)).toEqual({ kind: "register_first", reason: "expired" });
    expect(decide("register", null, done)).toEqual({ kind: "register_first", reason: "expired" });
  });
});

describe.each(["google", "microsoft", "yahoo"] as const)("%s registration", (provider) => {
  it("creates the account from Step 1 details, then signs in to the original destination", async () => {
    const { location, finish } = await roundTrip(provider, "mode=register", "sam@example.test");
    expect(location.toString()).not.toMatch(/555|Synthetic|financing/);
    expect(m.created).toEqual([{ pending: PENDING, email: "sam@example.test", password: null, channel: provider, emailConfirmed: true }]);
    expect(finish!.status).toBe(303);
    expect(m.links[0].target).toBe("https://vendingconnector.com/auth/callback?flow=registered&next=%2Ffinancing%3Fmachine%3Dm1");
    expect(finish!.cookies.get("vc_reg")?.maxAge).toBe(0);
    expect(finish!.cookies.get("vc_oidc")?.maxAge).toBe(0);
  });

  it("refuses to start without Step 1 and sends the customer there", async () => {
    m.lookup = { state: "none" };
    const res = await startProviderFlow(at(`/api/auth/${provider}?mode=register&next=%2Fmarketplace`), provider);
    expect(res.headers.get("location")).toBe("https://vendingconnector.com/signup?notice=expired&next=%2Fmarketplace");
    expect(res.cookies.get("vc_oidc")).toBeUndefined();
  });

  it("completes an existing account instead of creating a second one", async () => {
    m.existing = "existing-user";
    await roundTrip(provider, "mode=register", "sam@example.test");
    expect(m.created).toHaveLength(0);
    expect(m.secured).toEqual(["existing-user"]);
    expect(m.filled[0]).toEqual(["existing-user", "sam@example.test", { pending: PENDING, channel: provider }]);
  });

  it("sends a provider cancel back to Step 2 without creating anything", async () => {
    const start = await startProviderFlow(at(`/api/auth/${provider}?mode=register`, { vc_reg: "A".repeat(43) }), provider);
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    const res = await finishProviderFlow(at(`/api/auth/${provider}/callback?error=access_denied&state=${state}`, { vc_oidc: start.cookies.get("vc_oidc")!.value }), provider);
    expect(res.headers.get("location")).toBe("https://vendingconnector.com/signup?step=2&error=cancelled");
    expect(m.created).toHaveLength(0);
  });
});

describe("first-time social login (login mode)", () => {
  it.each(["yahoo", "google", "microsoft"] as const)("%s: an unknown email creates no account and goes to Step 1 with the destination", async (provider) => {
    const { finish } = await roundTrip(provider, "mode=login&next=%2Ffinancing", "new@example.test");
    expect(m.created).toHaveLength(0);
    expect(finish!.headers.get("location")).toBe("https://vendingconnector.com/signup?notice=no-account&next=%2Ffinancing");
    expect(finish!.headers.get("location")).not.toContain("new@example.test");
  });

  it("an existing account signs in normally and keeps its destination", async () => {
    m.existing = "existing-user";
    const { finish } = await roundTrip("yahoo", "flow=login&next=%2Fdashboard", "sam@yahoo.com", {});
    expect(finish!.status).toBe(303);
    expect(m.links[0]).toEqual({ email: "sam@yahoo.com", target: "https://vendingconnector.com/auth/callback?flow=login&next=%2Fdashboard" });
    expect(m.filled).toHaveLength(0);
  });
});

describe("unsafe identities are refused", () => {
  it("Microsoft work-tenant email without domain verification cannot reach an account", async () => {
    m.existing = "victim";
    const { finish } = await roundTrip("microsoft", "mode=login", "ceo@victim.test", { tid: "11111111-2222-3333-4444-555555555555" });
    expect(m.links).toHaveLength(0);
    expect(finish!.headers.get("location")).toMatch(/^https:\/\/vendingconnector\.com\/login\?error=Microsoft\+didn/);
  });

  it("Google unverified email is refused in registration", async () => {
    const { finish } = await roundTrip("google", "mode=register", "sam@example.test", { email_verified: false });
    expect(m.created).toHaveLength(0);
    expect(finish!.headers.get("location")).toBe("https://vendingconnector.com/signup?step=2&error=unverified_email");
  });

  it("a forged or missing flow cookie gets nowhere", async () => {
    const res = await finishProviderFlow(at("/api/auth/google/callback?code=c&state=s", { vc_oidc: "forged.value" }), "google");
    expect(res.headers.get("location")).toMatch(/\/login\?error=Your\+Google\+sign-in\+expired/);
    expect(m.created).toHaveLength(0);
  });

  it("a provider without credentials is not started", async () => {
    delete env.GOOGLE_SIGNIN_CLIENT_ID;
    const res = await startProviderFlow(at("/api/auth/google?mode=register", { vc_reg: "A".repeat(43) }), "google");
    expect(res.headers.get("location")).toBe("https://vendingconnector.com/signup?step=2&error=provider_unavailable");
  });

  it("a failed profile write is not reported as success", async () => {
    m.createResult = { ok: false, code: "PROFILE_FAILED" };
    const { finish } = await roundTrip("google", "mode=register", "sam@example.test");
    expect(m.links).toHaveLength(0);
    expect(finish!.headers.get("location")).toBe("https://vendingconnector.com/signup?step=2&error=save_failed");
  });

  it("an account created when the sign-in link fails goes to sign in, never back to a used-up registration", async () => {
    const accounts = await import("./accounts");
    vi.mocked(accounts.sessionRedirect).mockResolvedValueOnce(null);
    const { finish } = await roundTrip("google", "mode=register", "sam@example.test");
    expect(m.created).toHaveLength(1);
    const to = new URL(finish!.headers.get("location") ?? "");
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("error")).toBe("Your account is ready. Please sign in with Google to continue.");
    expect(to.searchParams.get("redirect")).toBe(PENDING.next);
  });
});

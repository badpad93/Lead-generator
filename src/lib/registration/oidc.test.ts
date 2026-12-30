import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authorizeUrl, encodeFlow, idTokenProblem, newFlow, readFlow, verifiedIdentity } from "./oidcFlow";
import { providerConfig, providerCredentials, serverProviders, testProviderBase, trustedEmail } from "./oidcProviders";

/* S4-01E: provider trust rules and the authorization-code flow. No network. */

const MS_CONSUMER = "9188040d-6c67-4c5b-b112-36a304b66dad";
const env = process.env as Record<string, string | undefined>;
const SAVED = ["SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_SIGNIN_CLIENT_ID", "GOOGLE_SIGNIN_CLIENT_SECRET", "YAHOO_CLIENT_ID", "YAHOO_CLIENT_SECRET", "AUTH_OIDC_TEST_BASE", "NEXT_PUBLIC_APP_URL"];
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of SAVED) saved[k] = env[k];
  env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-placeholder";
  env.GOOGLE_SIGNIN_CLIENT_ID = "google-client";
  env.GOOGLE_SIGNIN_CLIENT_SECRET = "google-placeholder";
  env.YAHOO_CLIENT_ID = "yahoo-client";
  env.YAHOO_CLIENT_SECRET = "yahoo-placeholder";
  env.NEXT_PUBLIC_APP_URL = "https://vendingconnector.com";
  delete env.AUTH_OIDC_TEST_BASE;
});
afterEach(() => {
  for (const k of SAVED) {
    if (saved[k] === undefined) delete env[k];
    else env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

describe("trusted provider email", () => {
  it("Google: only a verified address", () => {
    expect(trustedEmail("google", { email: "Sam@Example.test", email_verified: true })).toBe("sam@example.test");
    expect(trustedEmail("google", { email: "sam@example.test", email_verified: false })).toBeNull();
    expect(trustedEmail("google", { email: "sam@example.test" })).toBeNull();
  });

  it("Microsoft: personal accounts or a domain-verified address, never a bare work-tenant email", () => {
    expect(trustedEmail("microsoft", { email: "sam@outlook.test", tid: MS_CONSUMER })).toBe("sam@outlook.test");
    expect(trustedEmail("microsoft", { email: "sam@contoso.test", tid: "11111111-2222-3333-4444-555555555555", xms_edov: true })).toBe("sam@contoso.test");
    expect(trustedEmail("microsoft", { email: "ceo@victim.test", tid: "11111111-2222-3333-4444-555555555555" })).toBeNull();
    expect(trustedEmail("microsoft", { email: "ceo@victim.test", tid: "x", email_verified: true })).toBeNull();
  });

  it("Yahoo: verified, or Yahoo-issued when the claim is absent", () => {
    expect(trustedEmail("yahoo", { email: "sam@yahoo.com" })).toBe("sam@yahoo.com");
    expect(trustedEmail("yahoo", { email: "sam@ymail.com" })).toBe("sam@ymail.com");
    expect(trustedEmail("yahoo", { email: "sam@example.test", email_verified: true })).toBe("sam@example.test");
    expect(trustedEmail("yahoo", { email: "sam@example.test" })).toBeNull();
    expect(trustedEmail("yahoo", { email: "sam@yahoo.com", email_verified: false })).toBeNull();
  });

  it("rejects missing or malformed addresses", () => {
    expect(trustedEmail("google", { email_verified: true })).toBeNull();
    expect(trustedEmail("google", { email: "not an email", email_verified: true })).toBeNull();
  });
});

describe("provider configuration", () => {
  it("uses the real endpoints unless a loopback test base is set", () => {
    expect(providerConfig("google").authorizeUrl).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(testProviderBase({ AUTH_OIDC_TEST_BASE: "https://evil.example" })).toBeNull();
    expect(testProviderBase({ AUTH_OIDC_TEST_BASE: "http://10.0.0.5:80" })).toBeNull();
    expect(providerConfig("google", { AUTH_OIDC_TEST_BASE: "http://127.0.0.1:54399" }).tokenUrl).toBe("http://127.0.0.1:54399/oidc/google/token");
  });

  it("offers a provider only when both its id and secret are configured", () => {
    expect(serverProviders({ GOOGLE_SIGNIN_CLIENT_ID: "a", GOOGLE_SIGNIN_CLIENT_SECRET: "b" })).toEqual({ google: true, microsoft: false, yahoo: false });
    expect(providerCredentials("microsoft", { MICROSOFT_SIGNIN_CLIENT_ID: "a" })).toBeNull();
  });
});

describe("flow cookie", () => {
  const flow = () => newFlow({ provider: "google", mode: "register", next: "/financing", storefront: null }, Date.UTC(2026, 11, 30, 12));

  it("round-trips only with a matching state, provider and signature, within ten minutes", () => {
    const f = flow();
    const cookie = encodeFlow(f);
    const at = Date.UTC(2026, 11, 30, 12, 5);
    expect(readFlow(cookie, "google", f.state, at)).toEqual(f);
    expect(readFlow(cookie, "google", "wrong-state", at)).toBeNull();
    expect(readFlow(cookie, "yahoo", f.state, at)).toBeNull();
    expect(readFlow(cookie, "google", null, at)).toBeNull();
    expect(readFlow(cookie, "google", f.state, Date.UTC(2026, 11, 30, 12, 11))).toBeNull();
    expect(readFlow(`${cookie.slice(0, -2)}xx`, "google", f.state, at)).toBeNull();
  });

  it("carries no personal data and uses PKCE for Google", () => {
    const f = flow();
    const url = new URL(authorizeUrl(providerConfig("google"), providerCredentials("google")!, f));
    expect(url.searchParams.get("redirect_uri")).toBe("https://vendingconnector.com/api/auth/google/callback");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe(f.state);
    expect(url.searchParams.get("nonce")).toBe(f.nonce);
    expect(url.toString()).not.toMatch(/financing|555|@/);
    expect(Buffer.from(encodeFlow(f).split(".")[0], "base64url").toString()).not.toMatch(/@|555/);
  });
});

describe("id_token checks", () => {
  const cfg = providerConfig("google");
  const good = { iss: "https://accounts.google.com", aud: "google-client", exp: 2_000_000_000, nonce: "n1", sub: "123" };
  const check = (claims: Record<string, unknown>) => idTokenProblem({ cfg, clientId: "google-client", claims, nonce: "n1", nowSeconds: 1_900_000_000 });

  it("accepts a token for this client, flow and time", () => expect(check(good)).toBeNull());
  it.each([
    ["issuer", { iss: "https://evil.example" }],
    ["audience", { aud: "someone-else" }],
    ["expired", { exp: 1_800_000_000 }],
    ["nonce", { nonce: "replayed" }],
    ["subject", { sub: "" }],
  ])("rejects a bad %s", (problem, patch) => expect(check({ ...good, ...patch })).toBe(problem));
});

describe("verifiedIdentity", () => {
  const jwt = (claims: Record<string, unknown>) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
  const stubTokens = (claims: Record<string, unknown>, userinfo: Record<string, unknown> = {}) => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (String(url).includes("userinfo")) return Response.json(userinfo);
      return Response.json({ id_token: jwt(claims), access_token: "at" });
    }));
    return calls;
  };

  it("returns the verified Google email after checking the token", async () => {
    const f = newFlow({ provider: "google", mode: "register", next: null, storefront: null });
    const calls = stubTokens({ iss: "https://accounts.google.com", aud: "google-client", exp: 4_000_000_000, nonce: f.nonce, sub: "g-1", email: "sam@example.test", email_verified: true });
    expect(await verifiedIdentity("google", "code-1", f)).toEqual({ ok: true, email: "sam@example.test", subject: "g-1" });
    const body = String(calls[0].init?.body);
    expect(body).toContain("code_verifier=");
    expect(body).toContain("client_secret=");
  });

  it("refuses an unverified Google email and a replayed nonce", async () => {
    const f = newFlow({ provider: "google", mode: "register", next: null, storefront: null });
    stubTokens({ iss: "https://accounts.google.com", aud: "google-client", exp: 4_000_000_000, nonce: f.nonce, sub: "g-1", email: "sam@example.test", email_verified: false });
    expect(await verifiedIdentity("google", "c", f)).toEqual({ ok: false, reason: "unverified_email" });
    stubTokens({ iss: "https://accounts.google.com", aud: "google-client", exp: 4_000_000_000, nonce: "other", sub: "g-1", email: "sam@example.test", email_verified: true });
    expect(await verifiedIdentity("google", "c", f)).toEqual({ ok: false, reason: "id_token" });
  });

  it("Yahoo: basic auth, and the email from userinfo only when its subject matches", async () => {
    const f = newFlow({ provider: "yahoo", mode: "login", next: null, storefront: null });
    const base = { iss: "https://api.login.yahoo.com", aud: "yahoo-client", exp: 4_000_000_000, nonce: f.nonce, sub: "y-1" };
    const calls = stubTokens(base, { sub: "y-1", email: "sam@yahoo.com" });
    expect(await verifiedIdentity("yahoo", "c", f)).toEqual({ ok: true, email: "sam@yahoo.com", subject: "y-1" });
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toMatch(/^Basic /);
    stubTokens(base, { sub: "someone-else", email: "victim@yahoo.com" });
    expect(await verifiedIdentity("yahoo", "c", f)).toEqual({ ok: false, reason: "unverified_email" });
  });

  it("reports a failed code exchange", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad", { status: 400 })));
    const f = newFlow({ provider: "google", mode: "register", next: null, storefront: null });
    expect(await verifiedIdentity("google", "c", f)).toEqual({ ok: false, reason: "exchange" });
  });
});

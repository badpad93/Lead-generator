import { describe, it, expect, beforeEach, vi, afterAll } from "vitest";
import { NextRequest } from "next/server";

/**
 * SEC-04: QuickBooks OAuth state is bound to the admin session and the
 * connected company cannot be silently replaced. Synthetic data; no network,
 * no database.
 */

const exchange = vi.fn(async () => ({ access_token: "AT-new", refresh_token: "RT-new", expires_in: 3600 }));
vi.mock("@/lib/quickbooks", () => ({
  getOAuthUrl: (redirectUri: string, state: string) => `https://appcenter.intuit.com/connect/oauth2?redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`,
  exchangeCodeForTokens: () => exchange(),
  getAccountingApiBase: () => "https://sandbox-quickbooks.api.intuit.com",
}));

const auth = { adminBearer: "admin-1" as string | null, sessionUser: "admin-1" as string | null, adminIds: new Set(["admin-1", "admin-2"]) };
vi.mock("@/lib/adminAuth", () => ({
  getAdminUserId: async () => auth.adminBearer,
  isAdminByEmail: async () => false,
}));
vi.mock("@/lib/apiAuth", () => ({ getUserIdFromRequest: async () => auth.sessionUser }));

type Conn = { id: string; realm_id: string };
const db = { connections: [] as Conn[], insertFails: false, log: [] as string[] };
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    auth: { admin: { getUserById: async () => ({ data: { user: null } }) } },
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: (_c: string, id: string) => ({
              maybeSingle: async () => ({ data: { role: auth.adminIds.has(id) ? "admin" : "operator" }, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({ then: (resolve: (v: unknown) => void) => resolve({ data: db.connections.map((c) => ({ ...c })), error: null }) }),
        insert: (row: Conn) => ({
          select: () => ({
            single: async () => {
              db.log.push(`insert:${row.realm_id}`);
              if (db.insertFails) return { data: null, error: { message: "insert failed" } };
              db.connections.push({ id: "NEW", realm_id: row.realm_id });
              return { data: { id: "NEW" }, error: null };
            },
          }),
        }),
        update: (row: Conn) => ({
          eq: async (_c: string, id: string) => {
            db.log.push(`update:${id}:${row.realm_id}`);
            return { error: null };
          },
        }),
        delete: () => ({
          neq: async (_c: string, keep: string) => {
            db.log.push(`delete-except:${keep}`);
            db.connections = db.connections.filter((c) => c.id === keep);
            return { error: null };
          },
        }),
      };
    },
  },
}));
vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ CompanyInfo: { CompanyName: "Synthetic Co" } }) })));

import { GET as start } from "./oauth/route";
import { GET as callback } from "./oauth/callback/route";
import { QB_OAUTH_COOKIE, mintQbOAuthState, readQbOAuthCookie } from "@/lib/quickbooksOAuthCookie";

const SITE = "https://vendingconnector.com";

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = SITE;
  process.env.QB_CLIENT_SECRET = "qb-client-secret-synthetic";
  auth.adminBearer = "admin-1";
  auth.sessionUser = "admin-1";
  db.connections = [];
  db.insertFails = false;
  db.log = [];
  exchange.mockClear();
});
afterAll(() => vi.unstubAllGlobals());

function cookieFrom(res: Response): { value: string; raw: string } {
  const raw = res.headers.get("set-cookie") || "";
  const m = raw.match(new RegExp(`${QB_OAUTH_COOKIE}=([^;]*)`));
  return { value: m ? decodeURIComponent(m[1]) : "", raw };
}

async function startFlow(query = ""): Promise<{ state: string; cookie: string; res: Response }> {
  const res = await start(new NextRequest(`${SITE}/api/quickbooks/oauth${query}`, { headers: { authorization: "Bearer t" } }));
  const body = (await res.clone().json()) as { url?: string };
  const state = body.url ? new URL(body.url).searchParams.get("state") || "" : "";
  return { state, cookie: cookieFrom(res).value, res };
}

function cb(params: Record<string, string>, cookie?: string) {
  const url = new URL(`${SITE}/api/quickbooks/oauth/callback`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return callback(new NextRequest(url, { headers: cookie ? { cookie: `${QB_OAUTH_COOKIE}=${cookie}` } : {} }));
}

const isError = (res: Response) => (res.headers.get("location") || "").includes("qb=error");

describe("start route", () => {
  it("rejects non-admins without setting a cookie", async () => {
    auth.adminBearer = null;
    const { res } = await startFlow();
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("sets an httpOnly, Secure, SameSite=Lax, short-lived state cookie bound to the admin", async () => {
    const { res, state, cookie } = await startFlow();
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty("state");
    const raw = cookieFrom(res).raw.toLowerCase();
    expect(raw).toContain("httponly");
    expect(raw).toContain("secure");
    expect(raw).toContain("samesite=lax");
    expect(raw).toContain("path=/api/quickbooks/oauth");
    expect(raw).toMatch(/max-age=600/);
    const parsed = readQbOAuthCookie(cookie);
    expect(parsed).toMatchObject({ state, userId: "admin-1", replace: false });
  });

  it("records the explicit replace confirmation only with ?confirm_replace=1", async () => {
    const { cookie } = await startFlow("?confirm_replace=1");
    expect(readQbOAuthCookie(cookie)?.replace).toBe(true);
  });

  it("500 when QuickBooks is not configured (no signing key)", async () => {
    delete process.env.QB_CLIENT_SECRET;
    const { res } = await startFlow();
    expect(res.status).toBe(500);
  });
});

describe("callback state + session binding", () => {
  it("rejects a callback with no state cookie (forged / login-CSRF) before any token exchange", async () => {
    const res = await cb({ code: "c", realmId: "123", state: "anything" });
    expect(isError(res)).toBe(true);
    expect(exchange).not.toHaveBeenCalled();
    expect(db.log).toEqual([]);
  });

  it("rejects a state that does not match the cookie", async () => {
    const { cookie } = await startFlow();
    const res = await cb({ code: "c", realmId: "123", state: "00000000-0000-0000-0000-000000000000" }, cookie);
    expect(isError(res)).toBe(true);
    expect(exchange).not.toHaveBeenCalled();
  });

  it("rejects a tampered cookie (e.g. replace flag flipped)", async () => {
    const { state, cookie } = await startFlow();
    const parts = cookie.split(".");
    parts[2] = "1";
    const res = await cb({ code: "c", realmId: "123", state }, parts.join("."));
    expect(isError(res)).toBe(true);
    expect(exchange).not.toHaveBeenCalled();
  });

  it("rejects an expired cookie", async () => {
    const minted = mintQbOAuthState("admin-1", false, Date.now() - 11 * 60 * 1000)!;
    const res = await cb({ code: "c", realmId: "123", state: minted.state }, minted.cookieValue);
    expect(isError(res)).toBe(true);
    expect(exchange).not.toHaveBeenCalled();
  });

  it("rejects when there is no session, a different user's session, or a non-admin session", async () => {
    for (const [sessionUser, adminIds] of [
      [null, ["admin-1"]],
      ["admin-2", ["admin-1", "admin-2"]],
      ["admin-1", []],
    ] as const) {
      const { state, cookie } = await startFlow();
      auth.sessionUser = sessionUser;
      auth.adminIds = new Set(adminIds);
      const res = await cb({ code: "c", realmId: "123", state }, cookie);
      expect(isError(res), String(sessionUser)).toBe(true);
      auth.sessionUser = "admin-1";
      auth.adminIds = new Set(["admin-1", "admin-2"]);
    }
    expect(exchange).not.toHaveBeenCalled();
    expect(db.log).toEqual([]);
  });

  it("connects with a valid state + same admin session, and clears the one-time cookie", async () => {
    const { state, cookie } = await startFlow();
    const res = await cb({ code: "c", realmId: "123", state }, cookie);
    expect(res.headers.get("location")).toBe(`${SITE}/admin?qb=connected&company=Synthetic%20Co`);
    expect(cookieFrom(res).raw.toLowerCase()).toMatch(/max-age=0/);
    expect(db.log).toEqual(["insert:123"]);
  });
});

describe("callback never silently replaces the connected company", () => {
  it("refuses a different realm without confirm_replace and leaves the existing connection untouched", async () => {
    db.connections = [{ id: "OLD", realm_id: "111" }];
    const { state, cookie } = await startFlow();
    const res = await cb({ code: "c", realmId: "999", state }, cookie);
    expect(isError(res)).toBe(true);
    expect(db.log).toEqual([]);
    expect(db.connections).toEqual([{ id: "OLD", realm_id: "111" }]);
  });

  it("replaces a different realm only with confirm_replace=1, inserting before deleting", async () => {
    db.connections = [{ id: "OLD", realm_id: "111" }];
    const { state, cookie } = await startFlow("?confirm_replace=1");
    const res = await cb({ code: "c", realmId: "999", state }, cookie);
    expect(isError(res)).toBe(false);
    expect(db.log).toEqual(["insert:999", "delete-except:NEW"]);
    expect(db.connections).toEqual([{ id: "NEW", realm_id: "999" }]);
  });

  it("re-connecting the same company updates in place and deletes nothing", async () => {
    db.connections = [{ id: "OLD", realm_id: "111" }];
    const { state, cookie } = await startFlow();
    const res = await cb({ code: "c", realmId: "111", state }, cookie);
    expect(isError(res)).toBe(false);
    expect(db.log).toEqual(["update:OLD:111"]);
  });

  it("keeps the old connection when storing the new one fails", async () => {
    db.connections = [{ id: "OLD", realm_id: "111" }];
    db.insertFails = true;
    const { state, cookie } = await startFlow("?confirm_replace=1");
    const res = await cb({ code: "c", realmId: "999", state }, cookie);
    expect(isError(res)).toBe(true);
    expect(db.log).toEqual(["insert:999"]);
    expect(db.connections).toEqual([{ id: "OLD", realm_id: "111" }]);
  });
});

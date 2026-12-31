import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Middleware-level behavior. The Supabase clients are stubbed so no
 * network call happens; the auth gate is exercised with "no session".
 */
const authMock = vi.hoisted(() => ({ user: null as Record<string, unknown> | null }));
// S4-01E contact gate: the profile the service client returns (null: no profile row).
const profileMock = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, fail: false, reads: 0 }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: authMock.user }, error: null }),
      getSession: async () => ({ data: { session: null } }),
    },
  }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({
      select: (columns: string) => ({
        eq: () => ({
          maybeSingle: async () => {
            if (!columns.includes("phone")) return { data: null };
            profileMock.reads++;
            return profileMock.fail ? { data: null, error: { code: "57014" } } : { data: profileMock.row, error: null };
          },
        }),
      }),
    }),
  }),
}));

import { proxy } from "./proxy";
import { TOKEN_PAGE_PREFIXES } from "@/lib/tokenPages";
import { MARKETPLACE_CATEGORIES } from "@/lib/discovery/categories";
import { USE_CASES } from "@/lib/experience/useCases";

const PREVIEW_HOST = "lead-generator-git-claude-v-030322-jamespadden93-9369s-projects.vercel.app";
const saved: Record<string, string | undefined> = {};
const env = process.env as Record<string, string | undefined>;

function req(path: string, host = PREVIEW_HOST, cookies: Record<string, string> = {}): NextRequest {
  const r = new NextRequest(`https://${host}${path}`, { headers: { host } });
  for (const [k, v] of Object.entries(cookies)) r.cookies.set(k, v);
  return r;
}

beforeEach(() => {
  authMock.user = null;
  profileMock.row = null;
  profileMock.fail = false;
  profileMock.reads = 0;
  for (const k of ["VERCEL_ENV", "NODE_ENV"]) saved[k] = process.env[k];
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= "anon-placeholder";
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= "service-placeholder";
});
afterEach(() => {
  for (const k of ["VERCEL_ENV", "NODE_ENV"]) {
    if (saved[k] === undefined) delete env[k];
    else env[k] = saved[k];
  }
});

describe("canonical-host redirect in the proxy", () => {
  it("production: a noncanonical host gets a 301 to vendingconnector.com with path and query preserved", async () => {
    process.env.VERCEL_ENV = "production";
    const res = await proxy(req("/assistant?tab=1"));
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://vendingconnector.com/assistant?tab=1");
  });

  it("production: the canonical host itself is not redirected", async () => {
    process.env.VERCEL_ENV = "production";
    const res = await proxy(req("/", "vendingconnector.com"));
    expect(res.status).toBe(200);
  });

  it("preview: stays on the preview host", async () => {
    process.env.VERCEL_ENV = "preview";
    env.NODE_ENV = "production";
    const res = await proxy(req("/assistant"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("development: no redirect", async () => {
    process.env.VERCEL_ENV = "development";
    const res = await proxy(req("/assistant"));
    expect(res.status).toBe(200);
  });

  it("unset VERCEL_ENV: no redirect even when NODE_ENV=production", async () => {
    delete process.env.VERCEL_ENV;
    env.NODE_ENV = "production";
    const res = await proxy(req("/assistant"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    // A protected path still goes to the auth gate, never to the canonical host.
    const gated = await proxy(req("/dashboard"));
    expect(gated.status).toBe(307);
    expect(new URL(gated.headers.get("location")!).hostname).toBe(PREVIEW_HOST);
  });
});

describe("existing gates are unchanged on a preview host", () => {
  beforeEach(() => {
    process.env.VERCEL_ENV = "preview";
  });

  it("protected pages still bounce signed-out visitors to /login with the redirect param", async () => {
    const res = await proxy(req("/dashboard"));
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("redirect")).toBe("/dashboard");
  });

  it("/assistant passes through with the minimal-shell request header stamped (no site nav/footer)", async () => {
    process.env.VERCEL_ENV = "preview";
    const res = await proxy(req("/assistant"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-request-x-vc-customer-shell")).toBe("1");
    // A client-supplied value is discarded on an ordinary route.
    const plain = new NextRequest(`https://${PREVIEW_HOST}/marketplace`, { headers: { host: PREVIEW_HOST, "x-vc-customer-shell": "1" } });
    expect((await proxy(plain)).headers.get("x-middleware-request-x-vc-customer-shell")).toBeNull();
  });

  it("the Vinnie badge asset is public so the image optimizer can fetch it while signed out", async () => {
    process.env.VERCEL_ENV = "preview";
    const res = await proxy(req("/assistant/vinnie-vc-badge.png"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    // Other paths under /assistant/ are still gated.
    expect((await proxy(req("/assistant/anything-else"))).status).toBe(307);
  });

  it("public pages pass through", async () => {
    for (const p of ["/", "/login", "/assistant", "/coffee/o/twelve28"]) {
      const res = await proxy(req(p));
      expect(res.status, p).toBe(200);
    }
  });

  it("API routes pass through without an auth gate or canonical redirect", async () => {
    process.env.VERCEL_ENV = "production";
    const res = await proxy(req("/api/assistant/threads"));
    expect(res.status).toBe(200);
  });

  it("the storefront-customer lock still blocks non-allowlisted APIs and allows the assistant API", async () => {
    const lock = { vc_sf_lock: "abcd1234.twelve28" };
    const blocked = await proxy(req("/api/sales/leads", PREVIEW_HOST, lock));
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).code).toBe("CUSTOMER_RESTRICTED");
    const allowed = await proxy(req("/api/assistant/threads", PREVIEW_HOST, lock));
    expect(allowed.status).toBe(200);
  });
});

describe("contextual registration for gated marketplace pages (Sprint 3)", () => {
  const bounce = async (path: string, cookies: Record<string, string> = {}) => {
    const res = await proxy(req(path, "vendingconnector.com", cookies));
    expect(res.status, path).toBe(307);
    return new URL(res.headers.get("location")!);
  };

  // S4-01B: superseded the /join interstitial. The bounce now goes straight
  // into the signup wizard with the same destination, intent and credit.
  it("sends signed-out visitors straight to the signup wizard with the page, filters and listing kept", async () => {
    const loc = await bounce("/browse-requests?state=TX&urgency=asap");
    expect(loc.pathname).toBe("/signup");
    expect(loc.searchParams.get("next")).toBe("/browse-requests?state=TX&urgency=asap");
    expect(loc.searchParams.get("intent")).toBe("location-marketplace");
    const listing = await bounce("/machines-for-sale/abc-123");
    expect(listing.pathname).toBe("/signup");
    expect(listing.searchParams.get("next")).toBe("/machines-for-sale/abc-123");
  });

  it("keeps campaign tags and rep links on the bounce URL so attribution sees them", async () => {
    const loc = await bounce("/routes-for-sale?utm_source=newsletter&utm_campaign=routes&rep=Jane");
    expect(loc.pathname).toBe("/signup");
    expect(loc.searchParams.get("utm_source")).toBe("newsletter");
    expect(loc.searchParams.get("utm_campaign")).toBe("routes");
    expect(loc.searchParams.get("rep")).toBe("Jane");
    expect(loc.searchParams.get("next")).toBe("/routes-for-sale?utm_source=newsletter&utm_campaign=routes&rep=Jane");
  });

  it("financing applications and location requests need an account (S4-01B)", async () => {
    const financing = await bounce("/financing?machine=11111111-2222-4333-8444-555555555555&quote=q1");
    expect(financing.pathname).toBe("/signup");
    expect(financing.searchParams.get("intent")).toBe("financing");
    expect(financing.searchParams.get("next")).toBe("/financing?machine=11111111-2222-4333-8444-555555555555&quote=q1");
    const request = await bounce("/request-location?ref=rep-1");
    expect(request.searchParams.get("intent")).toBe("location-services");
    expect(request.searchParams.get("next")).toBe("/request-location?ref=rep-1");
  });

  it("keeps the emailed financing completion link and public financing information open", async () => {
    for (const p of ["/financing/complete-application?ref=abc", "/services/financing", "/services/location-services"]) {
      const res = await proxy(req(p, "vendingconnector.com"));
      expect(res.headers.get("location"), p).toBeNull();
    }
  });

  it("member areas keep the login bounce, now with the query kept", async () => {
    const loc = await bounce("/dashboard?tab=orders");
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("redirect")).toBe("/dashboard?tab=orders");
  });

  it("a storefront visitor keeps the branded login, never the platform pitch", async () => {
    const loc = await bounce("/coffee/orders", { vc_sf_ctx: "twelve28" });
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("storefront")).toBe("twelve28");
  });

  it("serves /join to signed-out visitors", async () => {
    const res = await proxy(req("/join?next=%2Fbrowse-requests", "vendingconnector.com"));
    expect(res.status).toBe(200);
  });
});

describe("REG-06: emailed token pages load signed out and are never indexed", () => {
  beforeEach(() => {
    process.env.VERCEL_ENV = "preview";
  });

  it.each(TOKEN_PAGE_PREFIXES.map((p) => `${p}0f3a9c2e`))("%s passes through signed out with noindex", async (path) => {
    const res = await proxy(req(path));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("ordinary public pages carry no noindex header", async () => {
    for (const p of ["/login", "/locators", "/non-circumvention"]) {
      expect((await proxy(req(p))).headers.get("x-robots-tag"), p).toBeNull();
    }
  });

  it("protected pages next to token pages are still gated", async () => {
    for (const p of ["/coffee/orders", "/placement/team", "/agreements"]) {
      expect((await proxy(req(p))).status, p).toBe(307);
    }
  });
});

describe("signed-out homepage (Sprint 2)", () => {
  it("serves the platform homepage at / and the service journeys publicly", async () => {
    const home = await proxy(req("/", "vendingconnector.com"));
    expect(home.headers.get("x-middleware-rewrite")).toBeNull();
    expect(home.headers.get("location")).toBeNull();
    for (const p of ["/services/coffee", "/services/financing"]) {
      const res = await proxy(req(p, "vendingconnector.com"));
      expect(res.headers.get("location")).toBeNull();
    }
  });
});

describe("customer journeys (Sprint 3)", () => {
  it("the journey pages are public and their options keep each page's own gate", async () => {
    const { JOURNEY_LIST } = await import("@/lib/experience/journeys");
    const publicPages = new Set(["/locators", "/smart-coolers"]);
    for (const j of JOURNEY_LIST) {
      const page = await proxy(req(`/${j.slug}`, "vendingconnector.com"));
      expect(page.headers.get("location"), j.slug).toBeNull();
      for (const o of j.options) {
        const res = await proxy(req(o.cta.href, "vendingconnector.com"));
        if (publicPages.has(o.cta.href)) expect(res.headers.get("location"), o.cta.href).toBeNull();
        else expect(res.headers.get("location"), o.cta.href).toMatch(/\/(login\?redirect=|signup\?(intent=[a-z-]+&)?next=)/);
      }
    }
  });
});

describe("How It Works is public", () => {
  it("serves /how-it-works to signed-out visitors", async () => {
    const res = await proxy(req("/how-it-works", "vendingconnector.com"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  // The page links public destinations directly and sends everything else
  // through signup and back; that choice must match the real auth gate.
  it.each(USE_CASES.map((u) => [u.id, u.start.href, u.start.public] as const))("%s start link (%s) public=%s matches the gate", async (_id, href, isPublic) => {
    const res = await proxy(req(href, "vendingconnector.com"));
    if (isPublic) expect(res.headers.get("location")).toBeNull();
    else expect(res.headers.get("location")).toMatch(/\/(login\?redirect=|signup\?(intent=[a-z-]+&)?next=)/);
  });
});

describe("Marketplace discovery is public", () => {
  it("serves /explore to signed-out visitors", async () => {
    const res = await proxy(req("/explore", "vendingconnector.com"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  // Preview cards and category CTAs link to the real pages; public ones must
  // stay public and gated ones must stay gated (previews never open them up).
  it.each(MARKETPLACE_CATEGORIES.map((c) => [c.id, c.href] as const))("%s links to %s behind the expected gate", async (id, href) => {
    const res = await proxy(req(href, "vendingconnector.com"));
    const gated = ["locations", "machines", "routes"].includes(id);
    if (gated) expect(res.headers.get("location")).toMatch(/\/(login\?redirect=|signup\?(intent=[a-z-]+&)?next=)/);
    else expect(res.headers.get("location")).toBeNull();
  });

  it.each(["/requests/abc", "/machines-for-sale/abc", "/routes-for-sale/abc"])("listing detail %s stays behind sign-in", async (path) => {
    const res = await proxy(req(path, "vendingconnector.com"));
    expect(res.headers.get("location")).toMatch(/\/(login\?redirect=|signup\?(intent=[a-z-]+&)?next=)/);
  });
});


describe("S4-01E contact gate (persisted profile, any provider or account age)", () => {
  const USER_ID = "abcd1234-0000-4000-8000-000000000001";
  const signedIn = (provider = "google") => ({
    id: USER_ID,
    email: "synthetic@example.test",
    email_confirmed_at: "2020-01-01T00:00:00Z",
    created_at: "2020-01-01T00:00:00Z",
    app_metadata: { provider },
    // Editable metadata claiming completeness must not count.
    user_metadata: { phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701", full_name: "Sam Synthetic" },
  });
  const complete = {
    role: "operator", storefront_tenant_id: null, full_name: "Sam Synthetic", email: "synthetic@example.test",
    phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701",
  };
  const unlocked = { vc_sf_lock: "abcd1234.-" };
  beforeEach(() => { process.env.VERCEL_ENV = "preview"; });

  it.each(["google", "azure", "yahoo", "email"])("sends an incomplete %s account to /complete-account, keeping the destination", async (provider) => {
    authMock.user = signedIn(provider);
    profileMock.row = { ...complete, phone: null };
    const res = await proxy(req("/financing?machine=abc", PREVIEW_HOST, unlocked));
    expect(res.headers.get("location")).toBe(`https://${PREVIEW_HOST}/complete-account?next=%2Ffinancing%3Fmachine%3Dabc`);
  });

  it.each(["/dashboard", "/request-location", "/marketplace", "/post-machine", "/my-listings", "/account"])("blocks %s for an incomplete account", async (path) => {
    authMock.user = signedIn();
    profileMock.row = { ...complete, zip: "" };
    const res = await proxy(req(path, PREVIEW_HOST, unlocked));
    expect(res.headers.get("location")).toMatch(new RegExp(`^https://${PREVIEW_HOST}/complete-account`));
  });

  it("treats a missing profile as incomplete", async () => {
    authMock.user = signedIn();
    const res = await proxy(req("/dashboard", PREVIEW_HOST, unlocked));
    expect(res.headers.get("location")).toBe(`https://${PREVIEW_HOST}/complete-account?next=%2Fdashboard`);
  });

  it("keeps the completion page, verification and auth pages open (no loop)", async () => {
    authMock.user = signedIn();
    profileMock.row = { ...complete, phone: null };
    for (const p of ["/complete-account", "/complete-account?next=%2Ffinancing", "/auth/callback", "/verify-email-required", "/privacy-policy"]) {
      expect((await proxy(req(p, PREVIEW_HOST, unlocked))).headers.get("location"), p).toBeNull();
    }
  });

  it("lets a complete account through and caches the result in a signed cookie", async () => {
    authMock.user = signedIn();
    profileMock.row = complete;
    const first = await proxy(req("/dashboard", PREVIEW_HOST, unlocked));
    expect(first.headers.get("location")).toBeNull();
    const cookie = first.cookies.get("vc_contact");
    expect(cookie?.httpOnly).toBe(true);
    profileMock.row = null;
    const again = await proxy(req("/dashboard", PREVIEW_HOST, { ...unlocked, vc_contact: cookie!.value }));
    expect(again.headers.get("location")).toBeNull();
  });

  it("ignores a cached cookie that is forged or belongs to someone else", async () => {
    authMock.user = signedIn();
    profileMock.row = complete;
    const issued = (await proxy(req("/dashboard", PREVIEW_HOST, unlocked))).cookies.get("vc_contact")!.value;
    profileMock.row = { ...complete, phone: null };
    authMock.user = { ...signedIn(), id: "ffff0000-0000-4000-8000-000000000009" };
    const other = await proxy(req("/dashboard", PREVIEW_HOST, { vc_sf_lock: "ffff0000.-", vc_contact: issued }));
    expect(other.headers.get("location")).toMatch(/\/complete-account/);
    authMock.user = signedIn();
    const forged = await proxy(req("/dashboard", PREVIEW_HOST, { ...unlocked, vc_contact: `${USER_ID}.9999999999.forged` }));
    expect(forged.headers.get("location")).toMatch(/\/complete-account/);
  });

  it("never grants access when the profile lookup fails", async () => {
    authMock.user = signedIn();
    profileMock.fail = true;
    const res = await proxy(req("/dashboard", PREVIEW_HOST, unlocked));
    expect(res.headers.get("location")).toMatch(/\/complete-account/);
    expect(res.cookies.get("vc_contact")).toBeUndefined();
  });

  it.each(["admin", "director_of_sales", "market_leader", "sales", "placement_partner"])("does not gate the staff or partner role %s", async (role) => {
    authMock.user = signedIn("email");
    profileMock.row = { role, storefront_tenant_id: null, full_name: "Staff Person", email: "synthetic@example.test" };
    const res = await proxy(req("/dashboard", PREVIEW_HOST, unlocked));
    expect(res.headers.get("location")).toBeNull();
  });

  it("does not change the root, signup, or join redirects for a complete account", async () => {
    authMock.user = signedIn();
    profileMock.row = complete;
    for (const p of ["/", "/signup", "/join"]) {
      expect((await proxy(req(p, PREVIEW_HOST, unlocked))).headers.get("location")).toBe(`https://${PREVIEW_HOST}/dashboard`);
    }
  });

  it("no longer holds a signed-in social account on /login (recovery happens on /complete-account)", async () => {
    authMock.user = signedIn("google");
    profileMock.row = { ...complete, phone: null };
    const res = await proxy(req("/login?redirect=%2Ffinancing", PREVIEW_HOST, unlocked));
    expect(res.headers.get("location")).toBe(`https://${PREVIEW_HOST}/financing`);
  });

  it("keeps the enrolled storefront lock ahead of the contact gate", async () => {
    authMock.user = signedIn("google");
    const res = await proxy(req("/login?redirect=%2Ffinancing", PREVIEW_HOST, { vc_sf_lock: "abcd1234.twelve28" }));
    expect(res.headers.get("location")).toBe(`https://${PREVIEW_HOST}/coffee/o/twelve28`);
  });
});

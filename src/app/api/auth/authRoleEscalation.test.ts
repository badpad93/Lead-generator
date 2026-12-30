import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/*
 * Phase 0A regression tests — SEC-01 (signup role) and SEC-09 (self
 * role change / metadata role). Supabase is fully mocked: no network,
 * no real accounts, synthetic data only.
 */

const state = vi.hoisted(() => ({
  upserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
  updates: [] as Array<{ table: string; row: Record<string, unknown> }>,
  currentRole: "operator" as string | null,
  existingProfile: null as Record<string, unknown> | null,
  authUser: {
    id: "user-1",
    email: "synthetic@example.test",
    user_metadata: {} as Record<string, unknown>,
  },
}));

vi.mock("@/lib/supabaseAdmin", () => {
  const from = (table: string) => {
    const chain: Record<string, unknown> = {};
    let mode: "select" | "update" | "upsert" = "select";
    let row: Record<string, unknown> = {};
    const self = () => chain;
    chain.select = vi.fn(self);
    chain.eq = vi.fn(self);
    chain.upsert = vi.fn((r: Record<string, unknown>) => {
      mode = "upsert";
      row = r;
      state.upserts.push({ table, row: r });
      return chain;
    });
    chain.update = vi.fn((r: Record<string, unknown>) => {
      mode = "update";
      row = r;
      state.updates.push({ table, row: r });
      return chain;
    });
    chain.insert = vi.fn(() => Promise.resolve({ error: null }));
    chain.maybeSingle = vi.fn(() =>
      Promise.resolve({ data: state.currentRole ? { role: state.currentRole } : null, error: null }),
    );
    chain.single = vi.fn(() => {
      if (mode === "select") {
        return Promise.resolve(
          state.existingProfile
            ? { data: state.existingProfile, error: null }
            : { data: null, error: { message: "not found" } },
        );
      }
      return Promise.resolve({ data: { id: "user-1", ...row }, error: null });
    });
    // count query for operator_listings (head: true) resolves via await
    (chain as { then?: unknown }).then = undefined;
    return chain;
  };
  return {
    supabaseAdmin: {
      from,
      auth: {
        admin: {
          listUsers: vi.fn(() => Promise.resolve({ data: { users: [] } })),
          createUser: vi.fn(() => Promise.resolve({ data: { user: { id: "user-1" } }, error: null })),
          deleteUser: vi.fn(() => Promise.resolve({})),
          updateUserById: vi.fn(() => Promise.resolve({})),
        },
      },
    },
  };
});

vi.mock("@/lib/signupLead", () => ({
  captureSignupLead: vi.fn(async () => ({ created: true, leadId: "test" })),
  notifyLocatorApplication: vi.fn(),
}));

const pending = vi.hoisted(() => ({
  savePending: vi.fn(async (..._args: unknown[]) => "r".repeat(43)),
}));
vi.mock("@/lib/registration/pendingRegistration", () => ({
  REGISTRATION_COOKIE: "vc_reg",
  PENDING_TTL_MINUTES: 60,
  savePending: pending.savePending,
  lookupPending: vi.fn(async () => ({ state: "none" })),
  discardPending: vi.fn(async () => undefined),
  networkOverLimit: vi.fn(async () => false),
  maybeCleanup: vi.fn(async () => undefined),
}));

vi.mock("@/lib/emailVerification", () => ({
  createAndSendVerificationEmail: vi.fn(() => Promise.resolve({ ok: true })),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: () => Promise.resolve({ data: { user: state.authUser }, error: null }),
    },
  }),
}));

function jsonReq(url: string, method: string, body: unknown, auth = true) {
  return new NextRequest(url, {
    method,
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: "Bearer synthetic-token" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  state.upserts = [];
  state.updates = [];
  state.currentRole = "operator";
  state.existingProfile = null;
  state.authUser.user_metadata = {};
});

// S4-01E: the role is chosen at Step 1 (/api/registration) and copied from
// the server-side pending registration when the account is created, so the
// SEC-01 role checks live there now. /api/auth/signup-email no longer reads
// a role, contact details or attribution from its body (signup-email/route.test.ts).
describe("POST /api/registration (SEC-01: the signup role)", () => {
  const step1 = { first_name: "Test", last_name: "User", phone: "512-555-0142", address: "1 Test St", city: "Austin", state: "TX", zip: "78701" };
  const savedRole = () => (vi.mocked(pending.savePending).mock.lastCall?.[2] as { role: string } | undefined)?.role;

  it.each(["admin", "sales", "market_leader", "director_of_sales", "placement_partner", "requestor"])(
    "stores role=operator when the body asks for %s",
    async (role) => {
      const { POST } = await import("../registration/route");
      const res = await POST(jsonReq("http://localhost/api/registration", "POST", { ...step1, role }, false));
      expect(res.status).toBe(200);
      expect(savedRole()).toBe("operator");
    },
  );

  it.each(["locator", "location_manager"])("keeps a legitimate %s choice", async (role) => {
    const { POST } = await import("../registration/route");
    await POST(jsonReq("http://localhost/api/registration", "POST", { ...step1, role }, false));
    expect(savedRole()).toBe(role);
  });

  it("allows the restricted customer role only with a storefront", async () => {
    const { POST } = await import("../registration/route");
    await POST(jsonReq("http://localhost/api/registration", "POST", { ...step1, role: "customer" }, false));
    expect(savedRole()).toBe("operator");
    await POST(jsonReq("http://localhost/api/registration", "POST", { ...step1, role: "customer", storefront_slug: "twelve28" }, false));
    expect(savedRole()).toBe("customer");
  });
});

describe("GET /api/auth/me auto-create (SEC-09)", () => {
  it.each(["admin", "sales", "sales_manager", "director_of_sales", "market_leader"])(
    "ignores user_metadata.role=%s",
    async (role) => {
      state.authUser.user_metadata = { role, full_name: "Meta User" };
      const { GET } = await import("./me/route");
      await GET(jsonReq("http://localhost/api/auth/me", "GET", undefined));
      const created = state.upserts.find((u) => u.table === "profiles");
      expect(created?.row.role).toBe("operator");
    },
  );
});

describe("PATCH /api/auth/me (SEC-09)", () => {
  it.each(["admin", "sales", "placement_partner", "manufacturer_partner", "customer"])(
    "does not let an operator switch to %s",
    async (role) => {
      const { PATCH } = await import("./me/route");
      await PATCH(jsonReq("http://localhost/api/auth/me", "PATCH", { role, city: "Austin" }));
      const upd = state.updates.find((u) => u.table === "profiles");
      expect(upd?.row).not.toHaveProperty("role");
      expect(upd?.row.city).toBe("Austin");
    },
  );

  it("still allows operator -> locator (with pending approval)", async () => {
    const { PATCH } = await import("./me/route");
    await PATCH(jsonReq("http://localhost/api/auth/me", "PATCH", { role: "locator" }));
    const upd = state.updates.find((u) => u.table === "profiles");
    expect(upd?.row.role).toBe("locator");
    expect(upd?.row.locator_status).toBe("pending_approval");
  });

  it("does not let an admin demote themselves via self-service", async () => {
    state.currentRole = "admin";
    const { PATCH } = await import("./me/route");
    await PATCH(jsonReq("http://localhost/api/auth/me", "PATCH", { role: "operator" }));
    expect(state.updates.find((u) => u.table === "profiles")?.row).not.toHaveProperty("role");
  });

  it("rejects unauthenticated requests", async () => {
    const { PATCH } = await import("./me/route");
    const res = await PATCH(jsonReq("http://localhost/api/auth/me", "PATCH", { role: "admin" }, false));
    expect(res.status).toBe(401);
  });
});

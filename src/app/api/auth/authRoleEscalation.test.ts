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

const validSignup = {
  first_name: "Test",
  last_name: "User",
  email: "synthetic@example.test",
  phone: "5555550100",
  address: "1 Test St",
  city: "Testville",
  state: "TX",
  zip: "75001",
  password: "correct-horse-battery",
};

beforeEach(() => {
  state.upserts = [];
  state.updates = [];
  state.currentRole = "operator";
  state.existingProfile = null;
  state.authUser.user_metadata = {};
});

describe("POST /api/auth/signup-email (SEC-01)", () => {
  it.each(["admin", "sales", "market_leader", "director_of_sales", "placement_partner"])(
    "stores role=operator when the body asks for %s",
    async (role) => {
      const { POST } = await import("./signup-email/route");
      const res = await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", { ...validSignup, role }, false));
      expect(res.status).toBe(200);
      const profile = state.upserts.find((u) => u.table === "profiles");
      expect(profile?.row.role).toBe("operator");
    },
  );

  it("keeps a legitimate locator choice", async () => {
    const { POST } = await import("./signup-email/route");
    await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", { ...validSignup, role: "locator" }, false));
    expect(state.upserts.find((u) => u.table === "profiles")?.row.role).toBe("locator");
  });
});

describe("POST /api/auth/signup-email (required contact details)", () => {
  const complete = validSignup;

  it("persists the required contact fields", async () => {
    const { POST } = await import("./signup-email/route");
    const res = await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", complete, false));
    expect(res.status).toBe(200);
    const profile = state.upserts.find((u) => u.table === "profiles")?.row;
    const contact = { email: validSignup.email, phone: validSignup.phone, address: validSignup.address, city: validSignup.city, state: "TX", zip: "75001" };
    expect(profile).toMatchObject({ role: "operator", ...contact });
    const { captureSignupLead } = await import("@/lib/signupLead");
    expect(captureSignupLead).toHaveBeenLastCalledWith(expect.objectContaining(contact));
  });

  it("rejects each missing contact field before creating an account", async () => {
    const { POST } = await import("./signup-email/route");
    for (const missing of ["first_name", "last_name", "email", "phone", "address", "city", "state", "zip"] as const) {
      const res = await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", { ...complete, [missing]: "" }, false));
      expect(res.status).toBe(400);
    }
    const short = await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", { ...complete, password: "short" }, false));
    expect(short.status).toBe(400);
  });

  it("keeps a sanitized intent and return path on the account, dropping unsafe ones", async () => {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const createUser = vi.mocked(supabaseAdmin.auth.admin.createUser);
    const { POST } = await import("./signup-email/route");
    createUser.mockClear();
    await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", { ...complete, intent: "coffee", next: "/coffee/orders" }, false));
    expect(createUser.mock.calls[0][0].user_metadata).toMatchObject({ signup_intent: "coffee", signup_next: "/coffee/orders" });
    createUser.mockClear();
    await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", { ...complete, intent: "admin", next: "https://evil.example" }, false));
    const meta = createUser.mock.calls[0][0].user_metadata as Record<string, unknown>;
    expect(meta.signup_intent).toBeUndefined();
    expect(meta.signup_next).toBeUndefined();
  });

  it("gives the CRM lead the signup intent and rep credit, never the password (S4-01B)", async () => {
    const { POST } = await import("./signup-email/route");
    const { captureSignupLead } = await import("@/lib/signupLead");
    await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", { ...complete, intent: "financing", next: "/financing?machine=m1", sales_rep_name: "Jane Rep" }, false));
    const input = vi.mocked(captureSignupLead).mock.lastCall?.[0] as unknown as Record<string, unknown>;
    expect(input).toMatchObject({ intent: { intent: "financing", next: "/financing?machine=m1" }, salesRep: "Jane Rep", channel: "email" });
    expect(JSON.stringify(input)).not.toContain(complete.password);
  });

  it("answers a duplicate email with 409 even when it is not on the first page of users", async () => {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    vi.mocked(supabaseAdmin.auth.admin.createUser).mockResolvedValueOnce({ data: { user: null }, error: { message: "A user with this email address has already been registered" } } as never);
    const { POST } = await import("./signup-email/route");
    const res = await POST(jsonReq("http://localhost/api/auth/signup-email", "POST", complete, false));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("ACCOUNT_EXISTS");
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

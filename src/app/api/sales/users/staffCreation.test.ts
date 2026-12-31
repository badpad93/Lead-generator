import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/* Phase 0A — SEC-10 (staff creation) and SEC-11 (legacy signup / admin allowlist). */

const state = vi.hoisted(() => ({ role: "market_leader", created: 0 }));

vi.mock("@/lib/salesAuth", () => ({
  getSalesUser: async () => ({ id: "caller", role: state.role }),
  isElevatedRole: (r: string) => r === "admin" || r === "director_of_sales" || r === "market_leader",
}));

vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        createUser: vi.fn(async () => {
          state.created++;
          return { data: { user: { id: "new", email: "new@example.test" } }, error: null };
        }),
      },
    },
    from: () => ({ upsert: async () => ({ error: null }) }),
  },
}));

const grants = vi.hoisted(() => ({ purposes: [] as string[] }));
vi.mock("@/lib/registration/creationGrant", () => ({
  withCreationGrant: async (_email: string, purpose: string, _pending: string | null, create: () => Promise<unknown>) => {
    grants.purposes.push(purpose);
    return create();
  },
}));

const req = (role: string) =>
  new NextRequest("http://localhost/api/sales/users", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "new@example.test", full_name: "New Person", role, password: "long-enough-pw" }),
  });

beforeEach(() => {
  state.created = 0;
  grants.purposes = [];
});

describe("POST /api/sales/users (SEC-10)", () => {
  it.each(["admin", "director_of_sales", "market_leader"])(
    "market_leader cannot create %s",
    async (role) => {
      state.role = "market_leader";
      const { POST } = await import("./route");
      const res = await POST(req(role));
      expect(res.status).toBe(403);
      expect(state.created).toBe(0);
    },
  );

  it("director cannot create an admin", async () => {
    state.role = "director_of_sales";
    const { POST } = await import("./route");
    expect((await POST(req("admin"))).status).toBe(403);
  });

  it("market_leader can still add a sales rep", async () => {
    state.role = "market_leader";
    const { POST } = await import("./route");
    expect((await POST(req("sales"))).status).toBe(201);
  });

  it("admin can create an admin", async () => {
    state.role = "admin";
    const { POST } = await import("./route");
    expect((await POST(req("admin"))).status).toBe(201);
    // S4-01E: staff creation runs inside a single-use "staff" creation grant.
    expect(grants.purposes).toEqual(["staff"]);
  });
});

describe("SEC-11", () => {
  it("legacy pre-confirmed signup route is removed", () => {
    const p = fileURLToPath(new URL("../../auth/signup/route.ts", import.meta.url));
    expect(existsSync(p)).toBe(false);
  });

  it("allowlisted admin email requires confirmation", async () => {
    const { isConfirmedAllowlistedAdmin, ADMIN_EMAIL_ALLOWLIST } = await import("@/lib/adminAuth");
    const listed = ADMIN_EMAIL_ALLOWLIST[0];
    expect(isConfirmedAllowlistedAdmin({ email: listed, email_confirmed_at: null })).toBe(false);
    expect(isConfirmedAllowlistedAdmin({ email: listed, email_confirmed_at: "2026-01-01T00:00:00Z" })).toBe(true);
    // Synthetic address that is not on the list:
    expect(isConfirmedAllowlistedAdmin({ email: "x@example.test", email_confirmed_at: "2026-01-01" })).toBe(false);
    // Unconfirmed never qualifies, whatever the address:
    expect(isConfirmedAllowlistedAdmin({ email: "x@example.test", email_confirmed_at: null })).toBe(false);
  });
});

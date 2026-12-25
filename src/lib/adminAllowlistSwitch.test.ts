import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

/*
 * Phase 0B — owner decision B2: the legacy admin email allowlist can be
 * switched off (ADMIN_EMAIL_FALLBACK=disabled) once the owner's database
 * role is verified; admin then comes from the database role only.
 * The allowlisted address is read from the module at run time and never
 * written into this file.
 */

const state = vi.hoisted(() => ({
  authUser: null as null | Record<string, unknown>,
  profileRole: null as string | null,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: state.authUser }, error: null }) } }),
}));
vi.mock("./supabaseAdmin", () => ({
  supabaseAdmin: {
    from: () => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) q[m] = () => q;
      q.single = async () => ({ data: state.profileRole ? { role: state.profileRole } : null });
      q.maybeSingle = q.single;
      return q;
    },
  },
}));

const req = () => new NextRequest("https://x.test/api/admin/x", { headers: { authorization: "Bearer t" } });
const original = process.env.ADMIN_EMAIL_FALLBACK;

beforeEach(() => {
  state.authUser = null;
  state.profileRole = null;
  delete process.env.ADMIN_EMAIL_FALLBACK;
});
afterEach(() => {
  if (original === undefined) delete process.env.ADMIN_EMAIL_FALLBACK;
  else process.env.ADMIN_EMAIL_FALLBACK = original;
  vi.restoreAllMocks();
});

async function listedUser() {
  const { ADMIN_EMAIL_ALLOWLIST } = await import("./adminAuth");
  return { id: "owner-id", email: ADMIN_EMAIL_ALLOWLIST[0], email_confirmed_at: "2026-01-01T00:00:00Z" };
}

describe("default (switch not set): current behaviour preserved", () => {
  it("a confirmed allowlisted user without the admin role is still admin, and the grant is logged without the email", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getAdminUserId } = await import("./adminAuth");
    state.authUser = await listedUser();
    state.profileRole = "operator";
    expect(await getAdminUserId(req())).toBe("owner-id");
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    expect(line).toContain("[admin-allowlist]");
    expect(line).not.toContain(String(state.authUser.email));
  });

  it("a database admin is admin without touching the list (no warning)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getAdminUserId } = await import("./adminAuth");
    state.authUser = { id: "db-admin", email: "someone@example.test", email_confirmed_at: "2026-01-01T00:00:00Z" };
    state.profileRole = "admin";
    expect(await getAdminUserId(req())).toBe("db-admin");
    expect(warn).not.toHaveBeenCalled();
  });

  it("an unconfirmed allowlisted email is never admin", async () => {
    const { getAdminUserId, isConfirmedAllowlistedAdmin } = await import("./adminAuth");
    state.authUser = { ...(await listedUser()), email_confirmed_at: null };
    state.profileRole = "operator";
    expect(await getAdminUserId(req())).toBeNull();
    expect(isConfirmedAllowlistedAdmin(state.authUser as { email: string })).toBe(false);
  });
});

describe("ADMIN_EMAIL_FALLBACK=disabled", () => {
  it.each(["disabled", "DISABLED", " disabled "])("the list grants nothing (%j)", async (value) => {
    process.env.ADMIN_EMAIL_FALLBACK = value;
    const { getAdminUserId, isConfirmedAllowlistedAdmin, isAdminByEmail, adminEmailFallbackEnabled } = await import("./adminAuth");
    const user = await listedUser();
    state.authUser = user;
    state.profileRole = "operator";
    expect(adminEmailFallbackEnabled()).toBe(false);
    expect(await getAdminUserId(req())).toBeNull();
    expect(isConfirmedAllowlistedAdmin(user)).toBe(false);
    expect(await isAdminByEmail(user.email)).toBe(false);
  });

  it("the verified owner keeps admin through the database role", async () => {
    process.env.ADMIN_EMAIL_FALLBACK = "disabled";
    const { getAdminUserId } = await import("./adminAuth");
    state.authUser = await listedUser();
    state.profileRole = "admin";
    expect(await getAdminUserId(req())).toBe("owner-id");
  });

  it("any other value keeps the list enabled (safe default)", async () => {
    process.env.ADMIN_EMAIL_FALLBACK = "enabled";
    const { adminEmailFallbackEnabled } = await import("./adminAuth");
    expect(adminEmailFallbackEnabled()).toBe(true);
  });
});

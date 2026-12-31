import { beforeEach, describe, expect, it, vi } from "vitest";

/* S4-01E account engine against a mocked Supabase admin client. Synthetic data only. */
const s = vi.hoisted(() => ({
  createUser: vi.fn(),
  deleteUser: vi.fn(async () => ({})),
  upsertError: null as null | { code: string },
  upserts: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ table: string; row: Record<string, unknown> }>,
  profile: null as Record<string, unknown> | null,
  grants: [] as string[],
  completed: [] as unknown[],
  leads: [] as Array<Record<string, unknown>>,
  welcomes: [] as string[],
  leadFails: false,
}));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    auth: { admin: { createUser: s.createUser, deleteUser: s.deleteUser } },
    from: (table: string) => ({
      upsert: async (row: Record<string, unknown>) => { s.upserts.push(row); return { error: s.upsertError }; },
      update: (row: Record<string, unknown>) => ({ eq: async () => { s.updates.push({ table, row }); return { error: null }; } }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: s.profile, error: null }) }) }),
    }),
  },
}));
vi.mock("./creationGrant", () => ({ withCreationGrant: async (_e: string, purpose: string, _p: string | null, fn: () => Promise<unknown>) => { s.grants.push(purpose); return fn(); } }));
vi.mock("./pendingRegistration", () => ({ completePending: async (p: unknown, id: string) => { s.completed.push([p, id]); return true; } }));
vi.mock("@/lib/signupLead", () => ({
  captureSignupLead: async (input: Record<string, unknown>) => { if (s.leadFails) throw new Error("crm down"); s.leads.push(input); return { created: true, leadId: "lead-1" }; },
  notifyLocatorApplication: async () => undefined,
  sendWelcomeOnce: async (id: string) => { s.welcomes.push(id); return true; },
}));

import { applyPendingToExistingAccount, createAccountFromPending, missingProfileFields } from "./accounts";

const PENDING = {
  id: "p1", firstName: "Sam", lastName: "Synthetic", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701",
  role: "operator" as const, intent: "financing", next: "/financing", salesRep: "Jane Rep", attribution: null, storefrontSlug: null,
  status: "pending" as const, userId: null, attempts: 0, expiresAt: "2026-12-30T20:00:00Z",
};

beforeEach(() => {
  s.createUser.mockReset().mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  s.deleteUser.mockClear();
  Object.assign(s, { upsertError: null, upserts: [], updates: [], profile: null, grants: [], completed: [], leads: [], welcomes: [], leadFails: false });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("createAccountFromPending", () => {
  it("creates inside a registration grant and stores every contact field on the profile", async () => {
    const res = await createAccountFromPending({ pending: PENDING, email: "sam@example.test", password: "correct-horse-battery", channel: "email", emailConfirmed: false });
    expect(res).toEqual({ ok: true, userId: "u1" });
    expect(s.grants).toEqual(["registration"]);
    const call = s.createUser.mock.calls[0][0];
    expect(call).toMatchObject({ email: "sam@example.test", password: "correct-horse-battery", email_confirm: false });
    // user_metadata (editable, copied into tokens) carries no phone or address.
    expect(JSON.stringify(call.user_metadata)).not.toMatch(/555|Synthetic Way|78701/);
    expect(s.upserts[0]).toMatchObject({ id: "u1", full_name: "Sam Synthetic", email: "sam@example.test", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701", role: "operator", referring_sales_rep_name: "Jane Rep" });
    expect(s.completed).toEqual([[PENDING, "u1"]]);
    expect(s.leads[0]).toMatchObject({ phone: "(512) 555-0142", channel: "email", intent: { intent: "financing", next: "/financing" } });
    expect(s.welcomes).toEqual([]);
  });

  it("gives social accounts a random password and the welcome once", async () => {
    await createAccountFromPending({ pending: PENDING, email: "sam@example.test", password: null, channel: "google", emailConfirmed: true });
    expect(s.createUser.mock.calls[0][0].password).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(s.welcomes).toEqual(["u1"]);
  });

  it("removes the account when the profile cannot be saved, and reports failure", async () => {
    s.upsertError = { code: "23514" };
    const res = await createAccountFromPending({ pending: PENDING, email: "sam@example.test", password: "correct-horse-battery", channel: "email", emailConfirmed: false });
    expect(res).toEqual({ ok: false, code: "PROFILE_FAILED" });
    expect(s.deleteUser).toHaveBeenCalledWith("u1");
    expect(s.completed).toHaveLength(0);
    expect(s.leads).toHaveLength(0);
  });

  it("keeps the account when the CRM is down (retried later), never failing registration", async () => {
    s.leadFails = true;
    const res = await createAccountFromPending({ pending: PENDING, email: "sam@example.test", password: null, channel: "yahoo", emailConfirmed: true });
    expect(res).toEqual({ ok: true, userId: "u1" });
    expect(s.deleteUser).not.toHaveBeenCalled();
  });

  it("answers a duplicate email without creating anything else", async () => {
    s.createUser.mockResolvedValue({ data: { user: null }, error: { message: "A user with this email address has already been registered" } });
    expect(await createAccountFromPending({ pending: PENDING, email: "sam@example.test", password: "x".repeat(10), channel: "email", emailConfirmed: false })).toEqual({ ok: false, code: "ACCOUNT_EXISTS" });
    expect(s.upserts).toHaveLength(0);
  });

  it("does not make sales leads for storefront customers", async () => {
    await createAccountFromPending({ pending: { ...PENDING, role: "customer", storefrontSlug: "twelve28" }, email: "c@example.test", password: "x".repeat(10), channel: "email", emailConfirmed: false });
    expect(s.leads).toHaveLength(0);
  });
});

describe("existing accounts", () => {
  it("fills only what is missing or invalid, keeping valid stored details", () => {
    const profile = { full_name: "Samuel Synthetic", phone: "555", address: "9 Kept Road", city: "", state: "TX", zip: null };
    expect(missingProfileFields(profile, PENDING)).toEqual({ phone: "(512) 555-0142", city: "Austin", zip: "78701" });
    expect(missingProfileFields(null, PENDING)).toEqual({ full_name: "Sam Synthetic", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701" });
  });

  it("completes the existing account and its CRM lead without a second account", async () => {
    s.profile = { full_name: "Samuel Synthetic", email: "sam@example.test", phone: null, address: "9 Kept Road", city: "Austin", state: "TX", zip: "78701" };
    await applyPendingToExistingAccount("existing", "sam@example.test", { pending: PENDING, channel: "google" });
    expect(s.createUser).not.toHaveBeenCalled();
    expect(s.updates).toEqual([{ table: "profiles", row: { phone: "(512) 555-0142" } }]);
    expect(s.completed).toEqual([[PENDING, "existing"]]);
    expect(s.leads[0]).toMatchObject({ email: "sam@example.test", phone: "(512) 555-0142" });
  });
});

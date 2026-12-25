import { describe, it, expect, vi, beforeEach } from "vitest";

/* Phase 0B — owner decision B4: the free Lead Generator is for APPROVED locators only. Synthetic data. */

const db = vi.hoisted(() => ({
  profile: null as null | Record<string, unknown>,
  entitlement: null as null | Record<string, unknown>,
  sub: null as null | Record<string, unknown>,
  pp: null as null | Record<string, unknown>,
}));

vi.mock("./supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const tables: Record<string, Record<string, unknown> | null> = {
        profiles: db.profile,
        account_entitlements: db.entitlement,
        lead_generator_subscriptions: db.sub,
        placement_partners: db.pp,
      };
      const data = tables[table] ?? null;
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data });
      return q;
    },
  },
}));

import { getLeadGeneratorAccess } from "./leadGeneratorAccess";

beforeEach(() => {
  db.profile = null;
  db.entitlement = null;
  db.sub = null;
  db.pp = null;
});

describe("Lead Generator access for locators (B4)", () => {
  it("approved locators get free access", async () => {
    db.profile = { id: "u", role: "locator", locator_status: "approved" };
    const a = await getLeadGeneratorAccess("u");
    expect(a.canAccessLeadGenerator).toBe(true);
    expect(a.reason).toBe("role_locator");
  });

  it.each(["pending_approval", "rejected", null, undefined])("locators with status %s have no access and no payment gate", async (status) => {
    db.profile = { id: "u", role: "locator", locator_status: status };
    const a = await getLeadGeneratorAccess("u");
    expect(a.canAccessLeadGenerator).toBe(false);
    expect(a.shouldShowPaymentGate).toBe(false);
    expect(a.reason).toBe("locator_not_approved");
  });

  it("an admin override still grants access to an unapproved locator", async () => {
    db.profile = { id: "u", role: "locator", locator_status: "pending_approval" };
    db.entitlement = { entitlement_key: "lead_generator_access", source: "admin_override", status: "active", metadata: null };
    expect((await getLeadGeneratorAccess("u")).canAccessLeadGenerator).toBe(true);
  });

  it("an active placement-partner contract keeps free access", async () => {
    db.profile = { id: "u", role: "locator", locator_status: "pending_approval" };
    db.pp = { id: "u", active: true };
    expect((await getLeadGeneratorAccess("u")).canAccessLeadGenerator).toBe(true);
  });
});

describe("other roles unchanged", () => {
  it("staff and placement partners stay free; operators need a subscription", async () => {
    db.profile = { id: "u", role: "sales" };
    expect((await getLeadGeneratorAccess("u")).canAccessLeadGenerator).toBe(true);
    db.profile = { id: "u", role: "placement_partner" };
    expect((await getLeadGeneratorAccess("u")).canAccessLeadGenerator).toBe(true);
    db.profile = { id: "u", role: "operator" };
    const op = await getLeadGeneratorAccess("u");
    expect(op.canAccessLeadGenerator).toBe(false);
    expect(op.shouldShowPaymentGate).toBe(true);
    db.sub = { status: "active", current_period_end: null, cancel_at_period_end: false };
    expect((await getLeadGeneratorAccess("u")).canAccessLeadGenerator).toBe(true);
  });

  it("no user → no access", async () => {
    expect((await getLeadGeneratorAccess(null)).canAccessLeadGenerator).toBe(false);
  });
});

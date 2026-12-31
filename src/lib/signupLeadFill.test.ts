import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * S4-01E §18: a registration for an email that already has a CRM lead fills
 * the lead's missing contact details instead of creating a second lead.
 * Ownership, status, notes and commissions are never written. Synthetic data.
 */
const db = vi.hoisted(() => ({
  leads: [] as Array<Record<string, unknown>>,
  inserts: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ id: unknown; row: Record<string, unknown> }>,
  updateError: null as null | { code: string },
}));
vi.mock("@/lib/supabaseAdmin", () => {
  const leadsQuery = () => {
    const filters: Record<string, unknown> = {};
    const q = {
      select: () => q,
      ilike: (_c: string, v: string) => { filters.email = v.replace(/\\(.)/g, "$1").toLowerCase(); return q; },
      eq: (c: string, v: unknown) => { filters[c] = v; return q; },
      order: () => q,
      limit: () => q,
      maybeSingle: async () => {
        const row = db.leads.find((l) => (filters.id ? l.id === filters.id : String(l.email).toLowerCase() === filters.email));
        return { data: row ?? null, error: null };
      },
      update: (row: Record<string, unknown>) => ({ eq: async (_c: string, id: unknown) => {
        if (db.updateError) return { error: db.updateError };
        db.updates.push({ id, row });
        Object.assign(db.leads.find((l) => l.id === id) ?? {}, row);
        return { error: null };
      } }),
      insert: (row: Record<string, unknown>) => { db.inserts.push(row); return { select: () => ({ single: async () => ({ data: { id: "lead-new" }, error: null }) }) }; },
    };
    return q;
  };
  return { supabaseAdmin: { from: (t: string) => (t === "sales_leads" ? leadsQuery() : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } };
});
vi.mock("@/lib/salesAccountResolver", () => ({ findOrCreateSalesAccount: async () => ({ id: "acct-1" }) }));

import { captureSignupLead, leadContactFill } from "./signupLead";

const INPUT = { email: "Sam@Example.test", fullName: "Sam Synthetic", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip: "78701", role: "operator", channel: "google" as const };

beforeEach(() => {
  db.leads = [];
  db.inserts = [];
  db.updates = [];
  db.updateError = null;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("leadContactFill", () => {
  it("fills blanks and an unusable phone, never a valid stored value", () => {
    expect(leadContactFill({ contact_name: "Samuel S.", phone: null, address: "", city: "Dallas", state: null, zip_code: "75001" }, INPUT))
      .toEqual({ phone: "(512) 555-0142", address: "1 Synthetic Way", state: "TX" });
    expect(leadContactFill({ phone: "n/a" }, INPUT).phone).toBe("(512) 555-0142");
    expect(leadContactFill({ phone: "512-555-9999" }, INPUT).phone).toBeUndefined();
  });
});

describe("captureSignupLead with an existing lead", () => {
  it("adds the newly submitted phone and address to the existing lead without a duplicate", async () => {
    db.leads = [{ id: "lead-1", email: "sam@example.test", contact_name: "Sam Synthetic", phone: null, address: null, city: null, state: null, zip_code: null, status: "contacted", assigned_to: "rep-7", notes: "Called twice", commission_rate: 10 }];
    const res = await captureSignupLead(INPUT);
    expect(res).toEqual({ leadId: "lead-1", created: false, filled: ["phone", "address", "city", "state", "zip_code"] });
    expect(db.inserts).toHaveLength(0);
    expect(db.updates[0].row).toEqual({ phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip_code: "78701" });
    expect(db.leads[0]).toMatchObject({ status: "contacted", assigned_to: "rep-7", notes: "Called twice", commission_rate: 10 });
  });

  it("is idempotent: a retry writes nothing", async () => {
    db.leads = [{ id: "lead-1", email: "sam@example.test", contact_name: "Sam Synthetic", phone: "(512) 555-0142", address: "1 Synthetic Way", city: "Austin", state: "TX", zip_code: "78701" }];
    expect((await captureSignupLead(INPUT)).filled).toEqual([]);
    expect(db.updates).toHaveLength(0);
  });

  it("keeps a valid phone the sales team already has", async () => {
    db.leads = [{ id: "lead-1", email: "sam@example.test", phone: "(214) 555-0199", address: "9 Kept Road", city: "Dallas", state: "TX", zip_code: "75001", contact_name: "Sam" }];
    expect((await captureSignupLead(INPUT)).filled).toEqual([]);
  });

  it("reports a failed update so it can be retried (the account is unaffected)", async () => {
    db.leads = [{ id: "lead-1", email: "sam@example.test", phone: null }];
    db.updateError = { code: "57014" };
    expect(await captureSignupLead(INPUT)).toEqual({ leadId: "lead-1", created: false, filled: [], failed: true });
  });
});

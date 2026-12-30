import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSupabaseStub, type StubStore } from "@/lib/assistant/__testutils__/supabaseStub";

/**
 * S4-01B: location requests come from a signed-in account. Anonymous
 * submits are refused before anything is written or sent; a signed-in
 * request keeps the existing lead, routing and workflow, with the workflow
 * owned by the verified caller. Synthetic data; email and workflows stubbed.
 */
const store: StubStore = {};
const stub = createSupabaseStub(store, []);
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => stub.from(t) } }));
const auth = { userId: null as string | null };
// S4-01E: the contact gate is covered in contactGate tests; open by default here.
const contactGate = vi.hoisted(() => ({ blocked: false }));
vi.mock("@/lib/registration/contactGateApi", () => ({
  contactRequiredResponse: async () =>
    contactGate.blocked ? Response.json({ code: "CONTACT_REQUIRED", redirect: "/complete-account" }, { status: 403 }) : null,
}));
vi.mock("@/lib/apiAuth", () => ({ getUserIdFromRequest: async () => auth.userId }));
const sent: unknown[] = [];
vi.mock("@/lib/monitoring/resend", () => ({ createResend: () => ({ emails: { send: async (m: unknown) => { sent.push(m); return {}; } } }) }));
vi.mock("@/lib/intakeEmail", () => ({ sendLocationRequestConfirmation: async (m: unknown) => { sent.push(m); } }));
vi.mock("@/lib/salesAutoAssign", () => ({ pickLeastLoadedSalesRep: async () => ({ userId: "rep-1", fullName: "Synthetic Rep" }) }));
const accounts: unknown[] = [];
vi.mock("@/lib/salesAccountResolver", () => ({ findOrCreateSalesAccount: async (a: unknown) => { accounts.push(a); return { id: "acct-1" }; } }));
const spawned: Array<{ leadId: string; opts: { customerId: string } }> = [];
vi.mock("@/lib/workflows/hooks", () => ({
  spawnFromLocationRequest: async (leadId: string, opts: { customerId: string }) => {
    spawned.push({ leadId, opts });
    return null;
  },
}));

import { POST } from "./route";

const U1 = "11111111-1111-4111-8111-000000000001";
const BODY = {
  business_name: "Synthetic Vending Co", contact_name: "Sam Operator", phone: "512-555-0199", email: "sam@example.test",
  address: "1 Synthetic Way, Austin, TX 78701", state: "TX", zip_codes: ["78701"], machine_count: 2, machine_type: "Combo",
};
const post = (body: unknown) => POST(new NextRequest("http://localhost/api/request-location", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  store.sales_leads = [];
  store.profiles = [];
  sent.length = 0;
  accounts.length = 0;
  spawned.length = 0;
  auth.userId = U1;
  contactGate.blocked = false;
});

describe("POST /api/request-location needs an account", () => {
  it("refuses an anonymous request without writing or sending anything", async () => {
    auth.userId = null;
    const res = await post(BODY);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ requires_sign_in: true });
    expect(store.sales_leads).toHaveLength(0);
    expect(accounts).toHaveLength(0);
    expect(spawned).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("S4-01E: refuses an account without complete contact details", async () => {
    contactGate.blocked = true;
    const res = await post(BODY);
    expect(res.status).toBe(403);
    expect(store.sales_leads).toHaveLength(0);
    expect(spawned).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("keeps validation for signed-in requests", async () => {
    const res = await post({ business_name: "Only A Name" });
    expect(res.status).toBe(400);
    expect(store.sales_leads).toHaveLength(0);
  });

  it("creates the request lead with the existing routing and gives the workflow to the caller", async () => {
    const res = await post({ ...BODY, user_id: "someone-else" });
    expect(res.status).toBe(200);
    expect(store.sales_leads).toHaveLength(1);
    expect(store.sales_leads[0]).toMatchObject({ source: "request-location", status: "new", assigned_to: "rep-1", email: BODY.email });
    expect(spawned).toHaveLength(1);
    expect(spawned[0].opts.customerId).toBe(U1);
  });
});

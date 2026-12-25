import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSupabaseStub, type StubStore } from "@/lib/assistant/__testutils__/supabaseStub";
import type { SalesUser } from "@/lib/salesAuth";

/*
 * SEC-12 regression: record-level scoping for /api/sales/<kind>/[id] routes.
 * Synthetic users and rows only; supabaseAdmin and getSalesUser are mocked.
 */
const store: StubStore = {};
const stub = createSupabaseStub(store, []);
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => stub.from(t) } }));
const acting: { user: SalesUser | null } = { user: null };
vi.mock("@/lib/salesAuth", async () => {
  const roles = await import("@/lib/salesRoles");
  return {
    getSalesUser: async () => acting.user,
    isElevatedRole: roles.isElevatedRole,
    canSeeTeamAssignedLeads: roles.canSeeTeamAssignedLeads,
  };
});

import { canAccessRecord, assertCanAccess } from "./assertCanAccess";
import { canAccessOrder, canAccessAgreement, canAccessLead } from "./accessRules";
import { POST as orderActivity } from "@/app/api/sales/orders/[id]/activity/route";
import { GET as leadGet } from "@/app/api/sales/leads/[id]/route";

const REP_A: SalesUser = { id: "rep-a", email: "a@example.test", role: "sales" };
const REP_B: SalesUser = { id: "rep-b", email: "b@example.test", role: "sales" };
const MANAGER: SalesUser = { id: "mgr", email: "m@example.test", role: "sales_manager" };
const LEADER: SalesUser = { id: "ml", email: "ml@example.test", role: "market_leader" };
const ADMIN: SalesUser = { id: "adm", email: "adm@example.test", role: "admin" };

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  store.sales_orders = [
    { id: "order-a", created_by: "rep-a", assigned_rep_id: null },
    { id: "order-assigned-a", created_by: "adm", assigned_rep_id: "rep-a" },
  ];
  store.sales_leads = [
    { id: "lead-a", assigned_to: "rep-a" },
    { id: "lead-unassigned", assigned_to: null },
  ];
  store.purchase_agreements = [
    { id: "ag-created-a", created_by: "rep-a", order_id: null },
    { id: "ag-from-order-a", created_by: "adm", order_id: "order-assigned-a" },
    { id: "ag-orphan", created_by: "adm", order_id: null },
  ];
  store.sales_accounts = [{ id: "acct-1" }];
  store.sales_deals = [{ id: "deal-1" }];
  store.order_activity_log = [];
});

describe("pure rules mirror the list routes", () => {
  it("orders: sales sees created/assigned only; every other role sees all", () => {
    expect(canAccessOrder({ created_by: "rep-a" }, REP_A)).toBe(true);
    expect(canAccessOrder({ assigned_rep_id: "rep-a" }, REP_A)).toBe(true);
    expect(canAccessOrder({ created_by: "rep-a" }, REP_B)).toBe(false);
    expect(canAccessOrder({ created_by: null, assigned_rep_id: null }, REP_A)).toBe(false);
    for (const u of [MANAGER, LEADER, ADMIN]) expect(canAccessOrder({ created_by: "x" }, u)).toBe(true);
  });
  it("leads: rep own, manager any assigned, elevated any", () => {
    expect(canAccessLead({ assigned_to: "rep-a" }, REP_A)).toBe(true);
    expect(canAccessLead({ assigned_to: "rep-a" }, REP_B)).toBe(false);
    expect(canAccessLead({ assigned_to: "rep-a" }, MANAGER)).toBe(true);
    expect(canAccessLead({ assigned_to: null }, MANAGER)).toBe(false);
    expect(canAccessLead({ assigned_to: null }, LEADER)).toBe(true);
  });
  it("agreements: sales via created_by or accessible source order", () => {
    expect(canAccessAgreement({ created_by: "rep-a" }, REP_A)).toBe(true);
    expect(canAccessAgreement({ created_by: "adm", order: { assigned_rep_id: "rep-a" } }, REP_A)).toBe(true);
    expect(canAccessAgreement({ created_by: "adm", order: { assigned_rep_id: "rep-a" } }, REP_B)).toBe(false);
    expect(canAccessAgreement({ created_by: "adm", order: null }, REP_A)).toBe(false);
    expect(canAccessAgreement({ created_by: "adm", order: null }, MANAGER)).toBe(true);
  });
});

describe("canAccessRecord / assertCanAccess", () => {
  it("rep A can act on their records; rep B cannot", async () => {
    expect(await canAccessRecord(REP_A, "order", "order-a")).toBe("ok");
    expect(await canAccessRecord(REP_A, "order", "order-assigned-a")).toBe("ok");
    expect(await canAccessRecord(REP_B, "order", "order-a")).toBe("forbidden");
    expect(await canAccessRecord(REP_B, "lead", "lead-a")).toBe("forbidden");
    expect(await canAccessRecord(REP_A, "lead", "lead-a")).toBe("ok");
    expect(await canAccessRecord(REP_A, "agreement", "ag-created-a")).toBe("ok");
    expect(await canAccessRecord(REP_A, "agreement", "ag-from-order-a")).toBe("ok");
    expect(await canAccessRecord(REP_B, "agreement", "ag-from-order-a")).toBe("forbidden");
    expect(await canAccessRecord(REP_A, "agreement", "ag-orphan")).toBe("forbidden");
  });
  it("managers and elevated roles keep their existing visibility", async () => {
    expect(await canAccessRecord(MANAGER, "order", "order-a")).toBe("ok");
    expect(await canAccessRecord(MANAGER, "lead", "lead-a")).toBe("ok");
    expect(await canAccessRecord(MANAGER, "lead", "lead-unassigned")).toBe("forbidden");
    expect(await canAccessRecord(LEADER, "lead", "lead-unassigned")).toBe("ok");
    expect(await canAccessRecord(ADMIN, "agreement", "ag-orphan")).toBe("ok");
  });
  it("accounts and deals stay visible to every sales user (list parity)", async () => {
    expect(await canAccessRecord(REP_B, "account", "acct-1")).toBe("ok");
    expect(await canAccessRecord(REP_B, "deal", "deal-1")).toBe("ok");
  });
  it("missing records are 404, out-of-scope records are 403", async () => {
    expect((await assertCanAccess(REP_A, "order", "nope"))?.status).toBe(404);
    expect((await assertCanAccess(REP_B, "order", "order-a"))?.status).toBe(403);
    expect(await assertCanAccess(REP_A, "order", "order-a")).toBeNull();
  });
});

describe("routes enforce the helper", () => {
  const post = (path: string, body: unknown) =>
    new NextRequest(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  it("rep B cannot write activity onto rep A's order", async () => {
    acting.user = REP_B;
    const res = await orderActivity(post("/api/sales/orders/order-a/activity", { description: "x" }), params("order-a"));
    expect(res.status).toBe(403);
    expect(store.order_activity_log).toHaveLength(0);
  });
  it("rep A can write activity onto their own order", async () => {
    acting.user = REP_A;
    const res = await orderActivity(post("/api/sales/orders/order-a/activity", { description: "x" }), params("order-a"));
    expect(res.status).toBe(201);
    expect(store.order_activity_log).toHaveLength(1);
  });
  it("rep B cannot read rep A's lead", async () => {
    acting.user = REP_B;
    const res = await leadGet(new NextRequest("http://localhost/api/sales/leads/lead-a"), params("lead-a"));
    expect(res.status).toBe(403);
  });
});

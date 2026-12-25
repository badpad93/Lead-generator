import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * TXN-01: a sales-order PATCH cannot set payment / invoice / amount state.
 * Admins may override only with a reason, and the override is audited.
 * Synthetic data; no database.
 */
type Op = { table: string; op: string; arg?: unknown };
const ops: Op[] = [];
const currentOrder = { id: "O1", payment_status: "unpaid", total_value: 1000, deposit_paid: false, invoice_status: "sent" };

vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      const rec = (op: string) => (arg?: unknown) => {
        if (op === "update" || op === "insert") ops.push({ table, op, arg });
        return b;
      };
      for (const m of ["select", "update", "insert", "eq", "limit", "order"]) b[m] = rec(m);
      b.maybeSingle = async () => ({ data: table === "sales_orders" ? currentOrder : null, error: null });
      b.single = async () => ({ data: { id: "O1" }, error: null });
      b.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: null });
      return b;
    },
  },
}));
const who = { role: "sales_rep" as string };
vi.mock("@/lib/salesAuth", () => ({
  getSalesUser: async () => ({ id: "U1", email: "rep@example.test", role: who.role }),
  isElevatedRole: (r: string) => ["admin", "director_of_sales", "market_leader"].includes(r),
}));

import { PATCH } from "./[id]/route";
import { splitOrderPatch } from "@/lib/orders/orderPatchPolicy";

const patch = (body: Record<string, unknown>) =>
  PATCH(new NextRequest("https://x.test/api/sales/orders/O1", { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "O1" }),
  });
const orderUpdates = () => ops.filter((o) => o.table === "sales_orders" && o.op === "update");

beforeEach(() => {
  ops.length = 0;
  who.role = "sales_rep";
});

describe("sales order PATCH money fields", () => {
  const moneyBodies: Record<string, unknown>[] = [
    { payment_status: "paid" },
    { deposit_paid: true },
    { total_value: 1 },
    { deposit_amount: 0 },
    { remaining_balance: 0 },
    { invoice_status: "paid" },
    { order_status: "paid" },
    { status: "deposit_paid" },
    { notes: "hi", payment_status: "paid" },
  ];

  for (const role of ["sales_rep", "sales_manager", "director_of_sales", "market_leader"]) {
    it(`${role}: rejected with 403 and nothing written`, async () => {
      who.role = role;
      for (const body of moneyBodies) {
        const res = await patch(body);
        expect(res.status, JSON.stringify(body)).toBe(403);
      }
      expect(ops).toHaveLength(0);
    });
  }

  it("non-money edits still work for sales users", async () => {
    const res = await patch({ notes: "call back", order_status: "shipped", fulfillment_status: "shipped" });
    expect(res.status).toBe(200);
    const u = orderUpdates();
    expect(u).toHaveLength(1);
    expect(Object.keys(u[0].arg as object).sort()).toEqual(["fulfillment_status", "notes", "order_status", "updated_at"]);
  });

  it("admin override requires a reason", async () => {
    who.role = "admin";
    const res = await patch({ payment_status: "paid" });
    expect(res.status).toBe(400);
    expect(ops).toHaveLength(0);
  });

  it("admin override with a reason is applied and audited with before/after", async () => {
    who.role = "admin";
    const res = await patch({ payment_status: "paid", deposit_paid: true, override_reason: "Paid by wire, confirmed with bank statement" });
    expect(res.status).toBe(200);
    expect(orderUpdates()).toHaveLength(1);
    const audit = ops.find((o) => o.table === "audit_logs" && o.op === "insert");
    expect(audit?.arg).toMatchObject({
      actor_id: "U1",
      action: "sales_order_financial_override",
      entity_type: "sales_order",
      entity_id: "O1",
      reason: "Paid by wire, confirmed with bank statement",
      before: { payment_status: "unpaid", deposit_paid: false },
      after: { payment_status: "paid", deposit_paid: true },
    });
    expect(ops.some((o) => o.table === "order_activity_log" && (o.arg as { activity_type: string }).activity_type === "financial_override")).toBe(true);
  });
});

describe("splitOrderPatch", () => {
  it("separates money fields and payment-asserting statuses", () => {
    const { general, money } = splitOrderPatch({ notes: "n", order_status: "paid", status: "shipped", total_value: 5, unknown_field: 1 });
    expect(general).toEqual({ notes: "n", status: "shipped" });
    expect(money).toEqual({ order_status: "paid", total_value: 5 });
  });
});

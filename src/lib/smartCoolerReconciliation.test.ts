import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
import { reconcile } from "./smartCoolerReconciliation";

const P = { status: "invoiced", qb_invoice_id: "QB-1", total_cents: 500000, amount_cents: 450000 };

describe("TXN-02 smart-cooler reconciliation", () => {
  it("paid orders need nothing", () => {
    expect(reconcile({ ...P, status: "paid" }, 0)).toMatchObject({ state: "paid", needs_attention: false });
  });
  it("a full recorded payment on an unpaid order is flagged", () => {
    expect(reconcile(P, 500000)).toMatchObject({ state: "payment_recorded_not_marked", needs_attention: true });
  });
  it("a partial payment is flagged with the amounts", () => {
    expect(reconcile(P, 100000)).toEqual({ state: "partially_paid", needs_attention: true, recorded_cents: 100000, due_cents: 500000 });
  });
  it("no payment yet is just awaiting payment", () => {
    expect(reconcile(P, 0)).toMatchObject({ state: "awaiting_payment", needs_attention: false });
  });
  it("orders without an invoice are not flagged", () => {
    expect(reconcile({ ...P, qb_invoice_id: null }, 0)).toMatchObject({ state: "no_invoice", needs_attention: false });
  });
  it("falls back to the machine amount when there is no total", () => {
    expect(reconcile({ ...P, total_cents: null }, 450000).state).toBe("payment_recorded_not_marked");
  });
});

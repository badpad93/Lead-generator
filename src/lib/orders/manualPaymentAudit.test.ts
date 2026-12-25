import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/* Phase 0A — TXN-01: every manual "mark paid" is written to audit_logs as an unverified, attributable action. */

const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => { inserts.push({ table, row }); return { error: null }; },
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { payment_status: "unpaid", order_status: "invoice_sent" } }) }) }),
    }),
  },
}));

beforeEach(() => { inserts.length = 0; });

describe("auditManualPayment", () => {
  it("records actor, role, before/after and the stated method and reference", async () => {
    const { auditManualPayment, readPaymentState } = await import("./manualPaymentAudit");
    const before = await readPaymentState("O1");
    await auditManualPayment({
      actorId: "U1", actorRole: "sales", orderId: "O1", action: "mark_paid",
      before, after: { payment_status: "paid" }, paymentMethod: "check", paymentReference: "CHK 1042",
    });
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe("audit_logs");
    expect(inserts[0].row).toMatchObject({
      actor_id: "U1",
      action: "manual_payment_marked",
      entity_type: "sales_order",
      entity_id: "O1",
      before: { payment_status: "unpaid" },
      after: { payment_status: "paid" },
      metadata: { status_action: "mark_paid", actor_role: "sales", payment_method: "check", payment_reference: "CHK 1042", verified_payment_event: false },
    });
  });

  it("defaults the method and ignores non-string input", async () => {
    const { auditManualPayment } = await import("./manualPaymentAudit");
    await auditManualPayment({ actorId: "U1", actorRole: "admin", orderId: "O1", action: "mark_deposit_paid", before: null, after: null, paymentMethod: { x: 1 }, paymentReference: 42 });
    expect(inserts[0].row.metadata).toMatchObject({ payment_method: "manual", payment_reference: null });
  });
});

describe("status route wiring", () => {
  const src = readFileSync(join(process.cwd(), "src/app/api/sales/orders/[id]/status/route.ts"), "utf8");
  it("captures the payment state before the update and audits after it", () => {
    const beforeIdx = src.indexOf("readPaymentState(id)");
    const updateIdx = src.indexOf('.from("sales_orders")\n    .update(updates)');
    const auditIdx = src.indexOf("auditManualPayment({");
    expect(beforeIdx).toBeGreaterThan(-1);
    expect(updateIdx).toBeGreaterThan(beforeIdx);
    expect(auditIdx).toBeGreaterThan(updateIdx);
    expect(src).toContain("MANUAL_PAYMENT_ACTIONS.has(action)");
  });
});

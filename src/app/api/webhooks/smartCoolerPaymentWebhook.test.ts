import { describe, it, expect, beforeEach, vi, afterAll } from "vitest";
import { NextRequest } from "next/server";

/**
 * TXN-02 + duplicate processing: a verified QuickBooks payment on a
 * smart-cooler invoice moves the purchase to "paid" exactly once, only when
 * QuickBooks reports the invoice settled; duplicate deliveries of the same
 * event are skipped by the payment_events ledger. Synthetic data only.
 */

// ── In-memory tables ─────────────────────────────────────────────────────
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const writes: { table: string; op: string; patch?: Row }[] = [];

function builder(table: string) {
  const filters: [string, string, unknown][] = [];
  let op: "select" | "update" | "insert" = "select";
  let patch: Row | undefined;
  const match = (r: Row) => filters.every(([kind, col, val]) => (kind === "eq") === (r[col] === val));
  const run = () => {
    const rows = (tables[table] ||= []);
    if (op === "update") {
      const hit = rows.filter(match);
      for (const r of hit) Object.assign(r, patch);
      writes.push({ table, op, patch });
      return hit.map((r) => ({ ...r }));
    }
    if (op === "insert") {
      writes.push({ table, op, patch });
      const row = { id: `${table}-${rows.length + 1}`, ...patch };
      rows.push(row);
      return [{ ...row }];
    }
    return rows.filter(match).map((r) => ({ ...r }));
  };
  const b: Record<string, unknown> = {
    select: () => b,
    update: (p: Row) => ((op = "update"), (patch = p), b),
    insert: (p: Row) => ((op = "insert"), (patch = p), b),
    eq: (c: string, v: unknown) => (filters.push(["eq", c, v]), b),
    neq: (c: string, v: unknown) => (filters.push(["neq", c, v]), b),
    not: () => b,
    in: () => b,
    limit: () => b,
    order: () => b,
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    single: async () => ({ data: run()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => void) => resolve({ data: run(), error: null }),
  };
  return b;
}
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: { from: (t: string) => builder(t) } }));

vi.mock("@/lib/paymentHandlers", () => ({
  handleLeadPurchaseCompleted: vi.fn(),
  handleAgreementPaymentCompleted: vi.fn(),
  handleMachinePurchaseCompleted: vi.fn(),
  handleCoffeeOrderCompleted: vi.fn(),
  handleMarketplacePurchaseCompleted: vi.fn(),
}));
vi.mock("@/lib/paymentIngest", () => ({ ingestQbPaymentEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/workflows/paymentSync", () => ({ syncWorkflowFromBalanceInvoicePaid: vi.fn(async () => 0) }));

const qb = { balance: 0 as number | Error };
const getInvoice = vi.fn(async () => {
  if (qb.balance instanceof Error) throw qb.balance;
  return { Id: "INV-9", Balance: qb.balance };
});
vi.mock("@/lib/quickbooks", () => ({
  verifyWebhookSignature: () => true,
  getConnection: async () => ({ realm_id: "R1", access_token: "t" }),
  getAccountingApiBase: () => "https://sandbox-quickbooks.api.intuit.com",
  getInvoice: () => getInvoice(),
}));
vi.stubGlobal(
  "fetch",
  vi.fn(async () => ({
    ok: true,
    json: async () => ({ Payment: { Id: "PAY-1", TotalAmt: 1000, Line: [{ LinkedTxn: [{ TxnType: "Invoice", TxnId: "INV-9" }] }] } }),
    text: async () => "",
  })),
);

import { POST } from "./quickbooks/route";
import { handleSmartCoolerPurchasePaid } from "@/lib/smartCoolerPayment";

const body = JSON.stringify({
  eventNotifications: [
    { realmId: "R1", dataChangeEvent: { entities: [{ name: "Payment", id: "PAY-1", operation: "Create", lastUpdated: "2026-12-01T00:00:00Z" }] } },
  ],
});
const deliver = () =>
  POST(new NextRequest("https://vendingconnector.com/api/webhooks/quickbooks", { method: "POST", body, headers: { "intuit-signature": "sig" } }));

const purchase = () => tables.smart_cooler_purchases[0];
const purchaseUpdates = () => writes.filter((w) => w.table === "smart_cooler_purchases" && w.op === "update");

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  writes.length = 0;
  qb.balance = 0;
  getInvoice.mockClear();
  tables.smart_cooler_purchases = [{ id: "SC1", qb_invoice_id: "INV-9", status: "invoiced" }];
  tables.payment_events = [];
});
afterAll(() => vi.unstubAllGlobals());

describe("smart-cooler purchase via the verified QuickBooks webhook", () => {
  it("a settled invoice moves the purchase to paid and records the event", async () => {
    expect((await deliver()).status).toBe(200);
    expect(purchase().status).toBe("paid");
    expect(getInvoice).toHaveBeenCalledTimes(1);
    expect(tables.payment_events).toHaveLength(1);
    expect(tables.payment_events[0].processed_at).toBeTruthy();
  });

  it("a duplicate delivery of the same event is skipped (processed once)", async () => {
    await deliver();
    await deliver();
    await deliver();
    expect(purchaseUpdates()).toHaveLength(1);
    expect(getInvoice).toHaveBeenCalledTimes(1);
    expect(tables.payment_events).toHaveLength(1);
  });

  it("a partially paid invoice leaves the purchase unpaid", async () => {
    qb.balance = 250;
    await deliver();
    expect(purchase().status).toBe("invoiced");
    expect(purchaseUpdates()).toHaveLength(0);
  });

  it("an unconfirmable invoice balance leaves the purchase unpaid", async () => {
    qb.balance = new Error("QB unreachable");
    await deliver();
    expect(purchase().status).toBe("invoiced");
  });
});

describe("handleSmartCoolerPurchasePaid", () => {
  it("is idempotent and conditional", async () => {
    expect(await handleSmartCoolerPurchasePaid({ qbInvoiceId: "INV-9", paymentId: "P", invoiceBalance: 0 })).toBe("paid");
    expect(await handleSmartCoolerPurchasePaid({ qbInvoiceId: "INV-9", paymentId: "P", invoiceBalance: 0 })).toBe("already_paid");
    expect(purchaseUpdates()).toHaveLength(1);
  });

  it("a concurrent writer that already flipped the row yields already_paid, not a second transition", async () => {
    // Simulate the race: row read as unpaid, but paid by the time of the write.
    const row = purchase();
    let reads = 0;
    Object.defineProperty(row, "status", {
      get: () => (reads++ === 0 ? "invoiced" : "paid"),
      set: () => undefined,
      enumerable: true,
      configurable: true,
    });
    expect(await handleSmartCoolerPurchasePaid({ qbInvoiceId: "INV-9", paymentId: "P", invoiceBalance: 0 })).toBe("already_paid");
  });

  it("not_found / partial / unverified", async () => {
    expect(await handleSmartCoolerPurchasePaid({ qbInvoiceId: "NOPE", paymentId: "P", invoiceBalance: 0 })).toBe("not_found");
    expect(await handleSmartCoolerPurchasePaid({ qbInvoiceId: "INV-9", paymentId: "P", invoiceBalance: 10 })).toBe("partial");
    expect(await handleSmartCoolerPurchasePaid({ qbInvoiceId: "INV-9", paymentId: "P", invoiceBalance: null })).toBe("unverified");
    expect(purchaseUpdates()).toHaveLength(0);
  });
});

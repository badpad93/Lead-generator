import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";

/**
 * SEC-13: webhooks fail closed and money state changes only after
 * verification. Synthetic data only; no network, no database.
 */

// ── Chainable Supabase recorder ──────────────────────────────────────────
type Op = { table: string; op: string; args: unknown[] };
const ops: Op[] = [];
const selectResults: Record<string, unknown> = {};
function builder(table: string) {
  const b: Record<string, unknown> = {};
  const rec = (op: string) => (...args: unknown[]) => {
    ops.push({ table, op, args });
    return b;
  };
  for (const m of ["select", "update", "insert", "eq", "neq", "in", "not", "limit", "order"]) b[m] = rec(m);
  b.maybeSingle = async () => ({ data: selectResults[table] ?? null, error: null });
  b.single = async () => ({ data: selectResults[table] ?? null, error: null });
  b.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: null });
  return b;
}
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: (t: string) => builder(t),
    storage: { from: () => ({ upload: vi.fn(), getPublicUrl: () => ({ data: null }) }) },
  },
}));
vi.mock("@/lib/stepGating", () => ({ checkStepGating: vi.fn(async () => ({ canAdvance: false })) }));

const paypal = {
  verify: vi.fn<(...a: unknown[]) => Promise<boolean>>(),
  capture: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
  details: vi.fn<(...a: unknown[]) => Promise<unknown>>(),
};
vi.mock("@/lib/paypal", () => ({
  verifyWebhookSignature: (...a: unknown[]) => paypal.verify(...a),
  captureOrder: (...a: unknown[]) => paypal.capture(...a),
  getOrderDetails: (...a: unknown[]) => paypal.details(...a),
}));

import { POST as paypalPOST } from "./paypal/route";
import { POST as esignPOST } from "./esign/route";
import { POST as dwollaPOST } from "./dwolla/route";
import { checkWebhookSignature } from "@/lib/pandadoc";
import { verifyWebhookSignature as qbVerify } from "@/lib/quickbooks";

const ENV_KEYS = ["PAYPAL_WEBHOOK_ID", "PANDADOC_WEBHOOK_SECRET", "DWOLLA_WEBHOOK_SECRET", "QB_WEBHOOK_VERIFIER_TOKEN"] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  ops.length = 0;
  for (const k of Object.keys(selectResults)) delete selectResults[k];
  paypal.verify.mockReset();
  paypal.capture.mockReset();
  paypal.details.mockReset();
  for (const k of ENV_KEYS) saved[k] = process.env[k];
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const writes = (table: string) => ops.filter((o) => o.table === table && (o.op === "update" || o.op === "insert"));

// ── PayPal ───────────────────────────────────────────────────────────────
function paypalReq(body: unknown) {
  return new NextRequest("https://x.test/api/webhooks/paypal", { method: "POST", body: JSON.stringify(body) });
}
const captureEvent = {
  event_type: "PAYMENT.CAPTURE.COMPLETED",
  resource: { id: "CAP-1", supplementary_data: { related_ids: { order_id: "ORD-1" } } },
};
const completedOrder = (value = "100.00", status = "COMPLETED") => ({
  id: "ORD-1",
  status: "COMPLETED",
  purchase_units: [{ payments: { captures: [{ id: "CAP-1", status, amount: { value, currency_code: "USD" } }] } }],
});

describe("PayPal webhook", () => {
  it("500 and no processing when PAYPAL_WEBHOOK_ID is unset", async () => {
    delete process.env.PAYPAL_WEBHOOK_ID;
    const res = await paypalPOST(paypalReq(captureEvent));
    expect(res.status).toBe(500);
    expect(paypal.verify).not.toHaveBeenCalled();
    expect(ops).toHaveLength(0);
  });

  it("401 and no processing on a bad signature", async () => {
    process.env.PAYPAL_WEBHOOK_ID = "WH-test";
    paypal.verify.mockResolvedValue(false);
    const res = await paypalPOST(paypalReq(captureEvent));
    expect(res.status).toBe(401);
    expect(ops).toHaveLength(0);
  });

  it("500 (PayPal retries) when verification itself is unavailable", async () => {
    process.env.PAYPAL_WEBHOOK_ID = "WH-test";
    paypal.verify.mockRejectedValue(new Error("PayPal credentials not configured"));
    const res = await paypalPOST(paypalReq(captureEvent));
    expect(res.status).toBe(500);
    expect(ops).toHaveLength(0);
  });

  it("marks paid only after re-fetching a COMPLETED capture with the right amount", async () => {
    process.env.PAYPAL_WEBHOOK_ID = "WH-test";
    paypal.verify.mockResolvedValue(true);
    paypal.details.mockResolvedValue(completedOrder("100.00"));
    selectResults.pipeline_payments = { id: "PP1", status: "pending", amount: 100, currency: "USD" };
    const res = await paypalPOST(paypalReq(captureEvent));
    expect(res.status).toBe(200);
    expect(paypal.details).toHaveBeenCalledWith("ORD-1");
    const w = writes("pipeline_payments");
    expect(w).toHaveLength(1);
    expect((w[0].args[0] as { status: string }).status).toBe("completed");
    // conditional write: never re-stamps an already-completed payment
    expect(ops.some((o) => o.op === "neq" && o.args[0] === "status" && o.args[1] === "completed")).toBe(true);
  });

  it("does not mark paid when PayPal's capture amount differs from the payment", async () => {
    process.env.PAYPAL_WEBHOOK_ID = "WH-test";
    paypal.verify.mockResolvedValue(true);
    paypal.details.mockResolvedValue(completedOrder("1.00"));
    selectResults.pipeline_payments = { id: "PP1", status: "pending", amount: 100, currency: "USD" };
    await paypalPOST(paypalReq(captureEvent));
    expect(writes("pipeline_payments")).toHaveLength(0);
  });

  it("does not mark paid when the capture is not COMPLETED", async () => {
    process.env.PAYPAL_WEBHOOK_ID = "WH-test";
    paypal.verify.mockResolvedValue(true);
    paypal.details.mockResolvedValue(completedOrder("100.00", "PENDING"));
    selectResults.pipeline_payments = { id: "PP1", status: "pending", amount: 100, currency: "USD" };
    await paypalPOST(paypalReq(captureEvent));
    expect(writes("pipeline_payments")).toHaveLength(0);
  });

  it("a duplicate delivery for an already-completed payment is a no-op (no capture, no write)", async () => {
    process.env.PAYPAL_WEBHOOK_ID = "WH-test";
    paypal.verify.mockResolvedValue(true);
    selectResults.pipeline_payments = { id: "PP1", status: "completed", amount: 100, currency: "USD" };
    const approved = { event_type: "CHECKOUT.ORDER.APPROVED", resource: { id: "ORD-1" } };
    expect((await paypalPOST(paypalReq(approved))).status).toBe(200);
    expect((await paypalPOST(paypalReq(captureEvent))).status).toBe(200);
    expect(paypal.capture).not.toHaveBeenCalled();
    expect(paypal.details).not.toHaveBeenCalled();
    expect(writes("pipeline_payments")).toHaveLength(0);
  });

  it("ORDER.APPROVED captures and marks paid only for a COMPLETED capture; otherwise 'approved'", async () => {
    process.env.PAYPAL_WEBHOOK_ID = "WH-test";
    paypal.verify.mockResolvedValue(true);
    selectResults.pipeline_payments = { id: "PP1", status: "created", amount: 100, currency: "USD" };
    const approved = { event_type: "CHECKOUT.ORDER.APPROVED", resource: { id: "ORD-1" } };

    paypal.capture.mockResolvedValueOnce(completedOrder("100.00", "PENDING"));
    await paypalPOST(paypalReq(approved));
    expect(paypal.capture).toHaveBeenCalledWith("ORD-1");
    expect((writes("pipeline_payments")[0].args[0] as { status: string }).status).toBe("approved");

    ops.length = 0;
    paypal.capture.mockResolvedValueOnce(completedOrder("100.00"));
    await paypalPOST(paypalReq(approved));
    expect((writes("pipeline_payments")[0].args[0] as { status: string }).status).toBe("completed");
  });
});

// ── PandaDoc ─────────────────────────────────────────────────────────────
const PD_SECRET = "pandadoc-shared-key-synthetic";
const hmacHex = (body: string, key = PD_SECRET) => createHmac("sha256", key).update(body).digest("hex");

describe("PandaDoc signature + e-sign webhook", () => {
  it("helper: misconfigured without a secret; raw secret is not a valid signature; HMAC is", () => {
    delete process.env.PANDADOC_WEBHOOK_SECRET;
    expect(checkWebhookSignature("{}", hmacHex("{}"))).toBe("misconfigured");
    process.env.PANDADOC_WEBHOOK_SECRET = PD_SECRET;
    expect(checkWebhookSignature("{}", PD_SECRET)).toBe("invalid");
    expect(checkWebhookSignature("{}", "")).toBe("invalid");
    expect(checkWebhookSignature("{}", hmacHex("{}", "other-key"))).toBe("invalid");
    expect(checkWebhookSignature("{}", hmacHex("{}"))).toBe("valid");
    expect(checkWebhookSignature('{"a":1}', hmacHex("{}"))).toBe("invalid");
  });

  const body = JSON.stringify([{ event: "document_completed", data: { id: "DOC-1" } }]);
  const esignReq = (query = "", headers: Record<string, string> = {}) =>
    new NextRequest(`https://x.test/api/webhooks/esign${query}`, { method: "POST", body, headers });

  it("500 and no processing without PANDADOC_WEBHOOK_SECRET", async () => {
    delete process.env.PANDADOC_WEBHOOK_SECRET;
    const res = await esignPOST(esignReq());
    expect(res.status).toBe(500);
    expect(ops).toHaveLength(0);
  });

  it("401 when the header carries the raw secret (old scheme) or a wrong HMAC", async () => {
    process.env.PANDADOC_WEBHOOK_SECRET = PD_SECRET;
    expect((await esignPOST(esignReq("", { "x-pandadoc-signature": PD_SECRET }))).status).toBe(401);
    expect((await esignPOST(esignReq(`?signature=${hmacHex(body, "x")}`))).status).toBe(401);
    expect(ops).toHaveLength(0);
  });

  it("accepts a correct HMAC in the ?signature= parameter", async () => {
    process.env.PANDADOC_WEBHOOK_SECRET = PD_SECRET;
    const res = await esignPOST(esignReq(`?signature=${hmacHex(body)}`));
    expect(res.status).toBe(200);
    expect(ops.some((o) => o.table === "esign_documents")).toBe(true);
  });
});

// ── Dwolla ───────────────────────────────────────────────────────────────
const DW_SECRET = "dwolla-secret-synthetic";
describe("Dwolla webhook", () => {
  const evt = JSON.stringify({ id: "E1", resourceId: "T1", topic: "customer_transfer_completed", timestamp: "2026-01-01" });
  const req = (sig: string) =>
    new NextRequest("https://x.test/api/webhooks/dwolla", { method: "POST", body: evt, headers: { "x-request-signature-sha-256": sig } });

  it("500 without DWOLLA_WEBHOOK_SECRET; 401 on a bad signature", async () => {
    delete process.env.DWOLLA_WEBHOOK_SECRET;
    expect((await dwollaPOST(req("00"))).status).toBe(500);
    process.env.DWOLLA_WEBHOOK_SECRET = DW_SECRET;
    expect((await dwollaPOST(req(hmacHex(evt, "wrong")))).status).toBe(401);
    expect(ops).toHaveLength(0);
  });

  it("a completed transfer write is conditional on not already paid (duplicate-safe)", async () => {
    process.env.DWOLLA_WEBHOOK_SECRET = DW_SECRET;
    expect((await dwollaPOST(req(hmacHex(evt, DW_SECRET)))).status).toBe(200);
    expect(ops.some((o) => o.table === "marketplace_payouts" && o.op === "neq" && o.args[0] === "status" && o.args[1] === "paid")).toBe(true);
  });
});

// ── QuickBooks webhook signature ─────────────────────────────────────────
describe("QuickBooks webhook signature", () => {
  it("fails closed without a verifier token and verifies the base64 HMAC", () => {
    delete process.env.QB_WEBHOOK_VERIFIER_TOKEN;
    expect(qbVerify("{}", "anything")).toBe(false);
    process.env.QB_WEBHOOK_VERIFIER_TOKEN = "qb-verifier-synthetic";
    const good = createHmac("sha256", "qb-verifier-synthetic").update("{}").digest("base64");
    expect(qbVerify("{}", good)).toBe(true);
    expect(qbVerify("{}", good.slice(0, -2) + "AA")).toBe(false);
    expect(qbVerify("{}", "")).toBe(false);
  });
});

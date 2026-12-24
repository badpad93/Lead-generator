import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { verifyWebhookSignature, captureOrder, getOrderDetails } from "@/lib/paypal";
import { withMonitoring } from "@/lib/monitoring";

/**
 * PayPal webhook (SEC-13).
 *
 *  - Fails closed: PAYPAL_WEBHOOK_ID unset → 500, nothing processed.
 *  - Every event is verified with PayPal's verify-webhook-signature API;
 *    an unverifiable event → 401 (or 500 if PayPal could not be reached,
 *    so PayPal retries later).
 *  - A pipeline payment is marked "completed" (paid) only when PayPal
 *    itself reports a COMPLETED capture for the order whose amount and
 *    currency match the payment row: for CHECKOUT.ORDER.APPROVED from the
 *    capture response, for PAYMENT.CAPTURE.COMPLETED by re-fetching the
 *    order from PayPal (the webhook body alone is never trusted for money).
 *  - Idempotent: a payment already "completed" is never re-captured or
 *    re-stamped, and the status write is conditional on not being completed.
 */

type PayPalCapture = { id?: string; status?: string; amount?: { value?: string; currency_code?: string } };
type PayPalOrderLike = {
  id?: string;
  status?: string;
  purchase_units?: { payments?: { captures?: PayPalCapture[] } }[];
};

interface PipelinePaymentRow {
  id: string;
  status: string | null;
  amount: number | string | null;
  currency: string | null;
}

function findCompletedCapture(order: PayPalOrderLike, captureId?: string | null): PayPalCapture | null {
  const captures = (order.purchase_units || []).flatMap((u) => u.payments?.captures || []);
  return captures.find((c) => c.status === "COMPLETED" && (!captureId || c.id === captureId)) ?? null;
}

function captureMatchesPayment(cap: PayPalCapture, payment: PipelinePaymentRow): boolean {
  const expected = Number(payment.amount);
  const actual = Number(cap.amount?.value);
  if (!Number.isFinite(expected) || !Number.isFinite(actual)) return false;
  if (Math.round(expected * 100) !== Math.round(actual * 100)) return false;
  const cur = (payment.currency || "USD").toUpperCase();
  return (cap.amount?.currency_code || "").toUpperCase() === cur;
}

async function markCompleted(payment: PipelinePaymentRow, captureId: string | null) {
  const now = new Date().toISOString();
  await supabaseAdmin
    .from("pipeline_payments")
    .update({
      status: "completed",
      external_payment_id: captureId,
      paid_at: now,
      updated_at: now,
    })
    .eq("id", payment.id)
    .neq("status", "completed");
}

function orderIdFor(eventType: string, resource: Record<string, unknown>): string | null {
  if (eventType === "CHECKOUT.ORDER.APPROVED") {
    return typeof resource.id === "string" ? resource.id : null;
  }
  const related = (resource.supplementary_data as { related_ids?: { order_id?: unknown } } | undefined)?.related_ids;
  return typeof related?.order_id === "string" ? related.order_id : null;
}

async function verify(req: NextRequest, webhookId: string, rawBody: string): Promise<NextResponse | null> {
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => {
    headers[k] = v;
  });
  let valid = false;
  try {
    valid = await verifyWebhookSignature(webhookId, headers, rawBody);
  } catch (e) {
    console.error("[paypal-webhook] verification unavailable:", e instanceof Error ? e.message : String(e));
    return NextResponse.json({ error: "Verification unavailable" }, { status: 500 });
  }
  if (!valid) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  return null;
}

async function handleApproved(orderId: string, payment: PipelinePaymentRow) {
  try {
    const captured = (await captureOrder(orderId)) as unknown as PayPalOrderLike;
    const cap = findCompletedCapture(captured);
    if (cap && captureMatchesPayment(cap, payment)) {
      await markCompleted(payment, cap.id ?? null);
      return;
    }
    console.error(`[paypal-webhook] capture for order ${orderId} not completed or amount mismatch; not marking paid`);
  } catch (e) {
    console.error("[paypal-webhook] capture failed:", e instanceof Error ? e.message : String(e));
  }
  await supabaseAdmin
    .from("pipeline_payments")
    .update({ status: "approved", updated_at: new Date().toISOString() })
    .eq("id", payment.id)
    .neq("status", "completed");
}

async function handleCaptureCompleted(orderId: string, captureId: string | null, payment: PipelinePaymentRow) {
  // Re-fetch from PayPal: only PayPal's own record of the capture counts.
  const order = (await getOrderDetails(orderId)) as unknown as PayPalOrderLike;
  const cap = findCompletedCapture(order, captureId);
  if (!cap || !captureMatchesPayment(cap, payment)) {
    console.error(`[paypal-webhook] capture ${captureId ?? "?"} on order ${orderId} not verified; not marking paid`);
    return;
  }
  await markCompleted(payment, cap.id ?? captureId);
}

type PayPalEvent = { event_type: string; resource: Record<string, unknown> };

/** Config check, parse and signature verification. Returns the event or the response to send. */
async function preflight(req: NextRequest): Promise<{ event: PayPalEvent } | { response: NextResponse }> {
  const rawBody = await req.text();
  const webhookId = process.env.PAYPAL_WEBHOOK_ID;
  if (!webhookId) {
    console.error("[paypal-webhook] PAYPAL_WEBHOOK_ID is not configured; refusing to process webhook");
    return { response: NextResponse.json({ error: "Webhook verification is not configured" }, { status: 500 }) };
  }
  let event: PayPalEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { response: NextResponse.json({ error: "Invalid payload" }, { status: 400 }) };
  }
  const denied = await verify(req, webhookId, rawBody);
  return denied ? { response: denied } : { event };
}

async function loadPayment(orderId: string): Promise<PipelinePaymentRow | null> {
  const { data } = await supabaseAdmin
    .from("pipeline_payments")
    .select("id, status, amount, currency")
    .eq("external_order_id", orderId)
    .maybeSingle();
  return data as PipelinePaymentRow | null;
}

const HANDLED = new Set(["CHECKOUT.ORDER.APPROVED", "PAYMENT.CAPTURE.COMPLETED"]);

async function monitoredPOST(req: NextRequest) {
  const pre = await preflight(req);
  if ("response" in pre) return pre.response;

  const eventType = pre.event.event_type;
  const resource = pre.event.resource || {};
  const orderId = HANDLED.has(eventType) ? orderIdFor(eventType, resource) : null;
  if (!orderId) return NextResponse.json({ ok: true });

  const payment = await loadPayment(orderId);
  // Unknown order, or already paid (duplicate / replayed delivery): no-op.
  if (!payment || payment.status === "completed") return NextResponse.json({ ok: true });

  try {
    if (eventType === "CHECKOUT.ORDER.APPROVED") await handleApproved(orderId, payment);
    else await handleCaptureCompleted(orderId, typeof resource.id === "string" ? resource.id : null, payment);
  } catch (e) {
    console.error("[paypal-webhook] processing failed:", e instanceof Error ? e.message : String(e));
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

// OPS-01: report thrown errors and 5xx responses.
export const POST = withMonitoring("webhook:paypal", monitoredPOST);

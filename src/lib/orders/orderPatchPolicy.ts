/**
 * TXN-01: which sales-order fields a client PATCH may write.
 *
 * Money state (totals, deposits, balances, payment / invoice status, and
 * order statuses that assert a payment) changes only from verified payment
 * events (QuickBooks webhook, payment ledger) or from an audited admin
 * override. Everything else stays client-editable for sales users as before.
 */

export const GENERAL_ORDER_FIELDS = [
  "status",
  "order_status",
  "order_type",
  "notes",
  "recipient_email",
  "agreement_status",
  "fulfillment_status",
  "next_required_action",
  "assigned_rep_id",
] as const;

export const MONEY_ORDER_FIELDS = [
  "total_value",
  "deposit_amount",
  "deposit_paid",
  "remaining_balance",
  "payment_status",
  "invoice_status",
] as const;

/** Order statuses that claim money was received; setting them is a money change. */
export const PAYMENT_ASSERTING_STATUSES = new Set(["paid", "deposit_paid"]);

export interface SplitOrderPatch {
  general: Record<string, unknown>;
  money: Record<string, unknown>;
}

export function splitOrderPatch(body: Record<string, unknown>): SplitOrderPatch {
  const general: Record<string, unknown> = {};
  const money: Record<string, unknown> = {};
  for (const key of GENERAL_ORDER_FIELDS) {
    if (!(key in body)) continue;
    const isStatus = key === "status" || key === "order_status";
    const target = isStatus && PAYMENT_ASSERTING_STATUSES.has(String(body[key])) ? money : general;
    target[key] = body[key];
  }
  for (const key of MONEY_ORDER_FIELDS) {
    if (key in body) money[key] = body[key];
  }
  return { general, money };
}

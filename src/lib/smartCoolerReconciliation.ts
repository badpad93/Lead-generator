/**
 * TXN-02: reconciliation view for smart-cooler purchases.
 *
 * Compares each purchase with the QuickBooks payments already recorded in
 * the payments ledger (by the verified webhook), so the team can see
 * partial payments and payments that arrived but did not mark the order
 * paid (e.g. QuickBooks balance could not be confirmed). Read-only: it
 * calls no payment provider and changes no order. Pure module, safe for
 * client components; the ledger lookup is in smartCoolerLedger.ts.
 */

export type ReconciliationState =
  | "paid"
  | "payment_recorded_not_marked"
  | "partially_paid"
  | "awaiting_payment"
  | "no_invoice";

export interface Reconciliation {
  state: ReconciliationState;
  recorded_cents: number;
  due_cents: number;
  needs_attention: boolean;
}

export const RECONCILIATION_LABELS: Record<ReconciliationState, string> = {
  paid: "Paid",
  payment_recorded_not_marked: "Payment received, not marked paid",
  partially_paid: "Partially paid",
  awaiting_payment: "Awaiting payment",
  no_invoice: "No invoice",
};

export function reconcile(
  purchase: { status: string | null; qb_invoice_id: string | null; total_cents: number | null; amount_cents: number | null },
  recordedCents: number,
): Reconciliation {
  const due = purchase.total_cents ?? purchase.amount_cents ?? 0;
  const base = { recorded_cents: recordedCents, due_cents: due };
  if (purchase.status === "paid") return { ...base, state: "paid", needs_attention: false };
  if (!purchase.qb_invoice_id) return { ...base, state: "no_invoice", needs_attention: false };
  if (recordedCents > 0 && recordedCents >= due) return { ...base, state: "payment_recorded_not_marked", needs_attention: true };
  if (recordedCents > 0) return { ...base, state: "partially_paid", needs_attention: true };
  return { ...base, state: "awaiting_payment", needs_attention: false };
}

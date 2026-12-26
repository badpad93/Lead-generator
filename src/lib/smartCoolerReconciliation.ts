import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * TXN-02: reconciliation view for smart-cooler purchases.
 *
 * Compares each purchase with the QuickBooks payments already recorded in
 * the payments ledger (by the verified webhook), so the team can see
 * partial payments and payments that arrived but did not mark the order
 * paid (e.g. QuickBooks balance could not be confirmed). Read-only: it
 * calls no payment provider and changes no order.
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

const toCents = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

async function invoiceRows(qbInvoiceIds: string[]): Promise<Map<string, string>> {
  const { data } = await supabaseAdmin
    .from("invoices")
    .select("id, provider_invoice_id")
    .eq("provider", "quickbooks")
    .in("provider_invoice_id", qbInvoiceIds);
  return new Map((data ?? []).map((i) => [String(i.id), String(i.provider_invoice_id)]));
}

/** QuickBooks invoice id -> total of recorded paid payments, in cents. */
export async function recordedPaymentsByInvoice(qbInvoiceIds: string[]): Promise<Record<string, number>> {
  if (qbInvoiceIds.length === 0) return {};
  const qbByRow = await invoiceRows(qbInvoiceIds);
  if (qbByRow.size === 0) return {};

  const { data: payments } = await supabaseAdmin
    .from("payments")
    .select("invoice_id, amount_cents, status")
    .in("invoice_id", [...qbByRow.keys()])
    .eq("status", "paid");
  const totals: Record<string, number> = {};
  for (const p of payments ?? []) {
    const qb = qbByRow.get(String(p.invoice_id));
    if (qb) totals[qb] = (totals[qb] ?? 0) + toCents(p.amount_cents);
  }
  return totals;
}

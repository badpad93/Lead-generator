import { supabaseAdmin } from "@/lib/supabaseAdmin";

/** TXN-02: recorded QuickBooks payments per invoice, from the payments ledger (server only, read-only). */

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

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { reportError } from "@/lib/monitoring";

/**
 * TXN-02: smart-cooler purchases are marked paid only from the verified
 * QuickBooks payment webhook (signature-checked, realm-checked, payment
 * re-fetched from QuickBooks by the webhook route), never from the client.
 *
 * Rules:
 *  - The QuickBooks invoice must be fully settled (Balance 0, read from
 *    QuickBooks by the caller). Unknown balance or a partial payment leaves
 *    the purchase as it is; the payment itself is still recorded in the
 *    payments ledger by ingestQbPaymentEvent.
 *  - Idempotent: the status write is conditional on the purchase not
 *    already being paid, so duplicate or concurrent deliveries of the same
 *    payment transition it at most once.
 */

export type SmartCoolerPaidResult = "paid" | "already_paid" | "not_found" | "partial" | "unverified";

export async function findSmartCoolerPurchaseByInvoice(qbInvoiceId: string): Promise<{ id: string; status: string | null } | null> {
  const { data } = await supabaseAdmin
    .from("smart_cooler_purchases")
    .select("id, status")
    .eq("qb_invoice_id", qbInvoiceId)
    .maybeSingle();
  return (data as { id: string; status: string | null } | null) ?? null;
}

export async function handleSmartCoolerPurchasePaid(params: {
  qbInvoiceId: string;
  paymentId: string;
  invoiceBalance: number | null;
}): Promise<SmartCoolerPaidResult> {
  const { qbInvoiceId, paymentId, invoiceBalance } = params;
  const purchase = await findSmartCoolerPurchaseByInvoice(qbInvoiceId);
  if (!purchase) return "not_found";
  if (purchase.status === "paid") return "already_paid";

  if (invoiceBalance === null || !Number.isFinite(invoiceBalance)) {
    console.error(`[smart-cooler-payment] could not confirm QB invoice ${qbInvoiceId} balance for payment ${paymentId}; not marking paid`);
    await reportError({
      source: "webhook:quickbooks:smart-cooler",
      message: "Smart-cooler payment received but the QuickBooks balance could not be confirmed; order left unpaid for review",
      severity: "error",
      context: { qb_invoice_id: qbInvoiceId, qb_payment_id: paymentId },
    });
    return "unverified";
  }
  if (invoiceBalance > 0.005) {
    console.warn(`[smart-cooler-payment] QB invoice ${qbInvoiceId} still has a balance after payment ${paymentId}; not marking paid`);
    await reportError({
      source: "webhook:quickbooks:smart-cooler",
      message: "Smart-cooler invoice partly paid; order left unpaid for review",
      severity: "warning",
      context: { qb_invoice_id: qbInvoiceId, qb_payment_id: paymentId, balance: invoiceBalance },
    });
    return "partial";
  }

  const { data: updated } = await supabaseAdmin
    .from("smart_cooler_purchases")
    .update({ status: "paid" })
    .eq("id", purchase.id)
    .neq("status", "paid")
    .select("id");
  return Array.isArray(updated) && updated.length > 0 ? "paid" : "already_paid";
}

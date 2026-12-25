import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Phase 0A — TXN-01: a manual "mark paid" / "mark deposit paid" is not a
 * verified payment event, so every one is written to audit_logs with the
 * actor, their role, the before/after payment state and the method and
 * reference they gave. Only administrators may perform it (owner decision B1).
 */
export const MANUAL_PAYMENT_ACTIONS = new Set(["mark_paid", "mark_deposit_paid"]);

/** Owner decision B1 (Phase 0B): only administrators may confirm a manual payment. */
export function canConfirmManualPayment(role: string | null | undefined): boolean {
  return role === "admin";
}

export const MANUAL_PAYMENT_DENIED_MESSAGE =
  "Only an administrator can confirm a manual payment. Ask an administrator to verify the payment and record it.";

export async function readPaymentState(orderId: string): Promise<Record<string, unknown> | null> {
  const { data } = await supabaseAdmin
    .from("sales_orders")
    .select("payment_status, order_status, deposit_paid, total_value, deposit_amount")
    .eq("id", orderId)
    .maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

export async function auditManualPayment(args: {
  actorId: string;
  actorRole: string;
  orderId: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  paymentMethod?: unknown;
  paymentReference?: unknown;
}): Promise<void> {
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : null);
  const { error } = await supabaseAdmin.from("audit_logs").insert({
    actor_id: args.actorId,
    action: "manual_payment_marked",
    entity_type: "sales_order",
    entity_id: args.orderId,
    reason: text(args.paymentReference),
    before: args.before,
    after: args.after,
    metadata: {
      status_action: args.action,
      actor_role: args.actorRole,
      payment_method: text(args.paymentMethod) ?? "manual",
      payment_reference: text(args.paymentReference),
      verified_payment_event: false,
    },
  });
  if (error) console.error("[status] manual payment audit write failed:", error.message);
}

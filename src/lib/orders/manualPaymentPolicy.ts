/*
 * Owner decision B1 (Phase 0B): manual payment confirmation is an
 * administrator action. Pure module (no server imports) so both API
 * routes and client pages share one rule.
 */

/** Owner decision B1 (Phase 0B): only administrators may confirm a manual payment. */
export function canConfirmManualPayment(role: string | null | undefined): boolean {
  return role === "admin";
}

/** Manual payment statuses that assert money was received (B1 applies). */
export const PAYMENT_RECEIVED_STATUSES = new Set(["paid", "partial"]);

export const MANUAL_PAYMENT_DENIED_MESSAGE =
  "Only an administrator can confirm a manual payment. Ask an administrator to verify the payment and record it.";

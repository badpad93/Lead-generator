/**
 * Phase 0A (owner decision 1): full bank account and routing numbers must
 * never appear in automated emails, notifications, logs or alerts. These
 * helpers produce the masked identifiers used everywhere outside the
 * authenticated, audit-logged admin payout workflow.
 */

const MASK = "••••";

/** "••••1234" from an account number; never returns more than the last 4 digits. */
export function maskAccountNumber(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 5) return MASK;
  return `${MASK}${digits.slice(-4)}`;
}

/** "j•••@example.com" for a payout email (Zelle/PayPal). */
export function maskEmail(value: string | null | undefined): string | null {
  if (!value) return null;
  const at = value.indexOf("@");
  if (at < 1) return MASK;
  return `${value[0]}•••${value.slice(at)}`;
}

export interface PayoutDestination {
  method?: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  payoutEmail?: string | null;
}

/**
 * One-line masked identifier, e.g. "ACH · First Bank · ••••1234" or
 * "Zelle · j•••@example.com". Routing numbers are never included.
 * Returns null when no payout destination is on file.
 */
export function maskedPayoutIdentifier(d: PayoutDestination): string | null {
  const parts = [d.method, d.bankName, maskAccountNumber(d.accountNumber) ?? maskEmail(d.payoutEmail)]
    .map((p) => (typeof p === "string" ? p.trim() : ""))
    .filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

interface SellerPayoutFields {
  payout_method?: string | null;
  payout_email?: string | null;
  payout_bank_name?: string | null;
  payout_routing_number?: string | null;
  payout_account_number?: string | null;
  payout_notes?: string | null;
  [key: string]: unknown;
}

/**
 * Strip full payout details from a seller record for list views, keeping a
 * masked identifier. Full details are fetched on demand through the
 * admin-only, audit-logged bank-info route.
 */
export function maskSellerPayout<T extends SellerPayoutFields>(seller: T | null): Record<string, unknown> | null {
  if (!seller) return null;
  const {
    payout_routing_number: _routing,
    payout_account_number: account,
    payout_email: email,
    payout_notes: notes,
    ...rest
  } = seller;
  return {
    ...rest,
    payout_masked: maskedPayoutIdentifier({
      method: seller.payout_method,
      bankName: seller.payout_bank_name,
      accountNumber: account,
      payoutEmail: email,
    }),
    has_payout_details: Boolean(account || email || seller.payout_bank_name),
    has_payout_notes: Boolean(notes),
  };
}

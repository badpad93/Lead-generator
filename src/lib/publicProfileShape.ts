/**
 * Public shape for `profiles` rows (SEC-03).
 *
 * Public operator endpoints used to `SELECT *` from `profiles` and then
 * subtract a couple of known-sensitive columns (Stripe IDs). That leaked
 * every other column — including the plaintext seller payout columns
 * from migration 079 (payout_bank_name, payout_routing_number,
 * payout_account_number, ...) — to anonymous callers.
 *
 * This module inverts the sanitizer to an allowlist: only the columns
 * named here can ever reach a public (non-owner, non-admin) response.
 *
 * When adding a new column to `profiles`:
 *   * If it is safe for the public to see on an operator's profile,
 *     add it to PUBLIC_PROFILE_COLUMNS.
 *   * Otherwise do nothing — it stays private automatically.
 *
 * NEVER add payout_*, bank, routing/account numbers, stripe_*, qb_*,
 * notification preferences, digest settings or access flags here.
 */

/** Columns a featured (paid listing) operator exposes publicly. */
export const PUBLIC_PROFILE_COLUMNS = [
  "id",
  "role",
  "full_name",
  "company_name",
  "email",
  "phone",
  "website",
  "bio",
  "address",
  "city",
  "state",
  "zip",
  "country",
  "verified",
  "rating",
  "review_count",
  "featured",
  "avatar_url",
  "logo_url",
  "created_at",
] as const;

/** Comma-separated select list for Supabase `.select()` calls. */
export const PUBLIC_PROFILE_SELECT = PUBLIC_PROFILE_COLUMNS.join(", ");

/**
 * Columns that must never appear in a public profile payload. Used by
 * tests and as a belt-and-braces final strip.
 */
const SENSITIVE_PROFILE_COLUMN = /^(payout_|stripe_|qb_|bank|routing|account_number)|(_routing_number|_account_number|_bank_name)$/;

export function isSensitiveProfileColumn(column: string): boolean {
  return SENSITIVE_PROFILE_COLUMN.test(column);
}

/** Keep only allowlisted columns from a profile row. */
export function pickPublicProfile(
  row: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!row) return null;
  const out: Record<string, unknown> = {};
  for (const col of PUBLIC_PROFILE_COLUMNS) {
    if (col in row) out[col] = row[col];
  }
  return out;
}

/** Columns kept for non-featured operators, with their fallbacks. */
const NON_FEATURED_DEFAULTS: Record<string, unknown> = {
  city: null,
  zip: null,
  state: null,
  verified: false,
  rating: 0,
  review_count: 0,
  role: "operator",
  created_at: null,
};

/** Identity fields hidden for non-featured operators. */
const NON_FEATURED_HIDDEN: Record<string, unknown> = {
  featured: false,
  full_name: "Operator",
  company_name: null,
  email: null,
  phone: null,
  website: null,
  bio: null,
  address: null,
  avatar_url: null,
  logo_url: null,
};

/**
 * Public operator profile, honouring the featured-listing business rule:
 * featured operators ($29.99/mo) show their full public profile; everyone
 * else is reduced to location + reputation only.
 */
export function publicOperatorProfile(
  row: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!row) return null;
  if (row.featured === true) {
    return { ...pickPublicProfile(row), featured: true };
  }
  const out: Record<string, unknown> = { id: row.id };
  for (const [col, fallback] of Object.entries(NON_FEATURED_DEFAULTS)) {
    out[col] = row[col] ?? fallback;
  }
  return { ...out, ...NON_FEATURED_HIDDEN };
}

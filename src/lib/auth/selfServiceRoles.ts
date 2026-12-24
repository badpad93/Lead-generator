/**
 * Self-service role policy (Phase 0A, SEC-01 / SEC-09).
 *
 * The role column is the root of trust for the whole platform, so a
 * role supplied by a browser (signup body, PATCH body, user_metadata —
 * which the user can rewrite at will via supabase.auth.updateUser) must
 * never be trusted beyond this allowlist. Staff and partner roles
 * (admin, sales*, market_leader, director_of_sales, placement_partner,
 * manufacturer_partner) are granted only by staff through admin routes.
 */

/** Roles a person may pick for themselves at signup or on their profile. */
export const SELF_SERVICE_ROLES = ["operator", "locator", "location_manager"] as const;
export type SelfServiceRole = (typeof SELF_SERVICE_ROLES)[number];

const SELF_SERVICE_SET: ReadonlySet<string> = new Set(SELF_SERVICE_ROLES);

/**
 * Roles a user may currently hold and still change *from* via
 * self-service. "requestor" is a legacy self-service value. Users
 * with no profile yet (null/empty) are also allowed. Staff, partner and
 * storefront-customer roles cannot self-change.
 */
const SELF_CHANGEABLE_FROM: ReadonlySet<string> = new Set([
  ...SELF_SERVICE_ROLES,
  "requestor",
]);

export const DEFAULT_SELF_SERVICE_ROLE: SelfServiceRole = "operator";

export function isSelfServiceRole(value: unknown): value is SelfServiceRole {
  return typeof value === "string" && SELF_SERVICE_SET.has(value);
}

/**
 * Resolve the role for a brand-new account from untrusted input.
 *
 * - A self-service role is kept.
 * - "customer" (the storefront-invite role, the most restricted role on
 *   the platform — the proxy locks it to the coffee storefront) is kept;
 *   it grants nothing an attacker could use to escalate.
 * - Anything else (including admin/staff/partner values) becomes the
 *   default operator role.
 */
export function resolveSignupRole(input: unknown): SelfServiceRole | "customer" {
  const value = typeof input === "string" ? input.trim() : "";
  if (isSelfServiceRole(value)) return value;
  if (value === "customer") return "customer";
  return DEFAULT_SELF_SERVICE_ROLE;
}

/**
 * Whether a signed-in user may change their own role from `current` to
 * `target` through self-service (PATCH /api/auth/me).
 */
export function canSelfChangeRole(current: string | null | undefined, target: unknown): boolean {
  if (!isSelfServiceRole(target)) return false;
  if (!current) return true;
  return SELF_CHANGEABLE_FROM.has(current);
}

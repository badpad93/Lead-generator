import { isProfileContactComplete, type ProfileContact } from "./contactRules";

/**
 * S4-01E completion rule, decided from the persisted profile (never from
 * user_metadata, which the user can edit and providers rewrite on every
 * social sign-in). Pure module.
 *
 * - Standard customer roles (operator, locator, location_manager,
 *   requestor, and customer outside a storefront) need first and last name,
 *   email, phone, street, city, state and ZIP before protected features.
 * - Exempt, from authoritative relationships only: staff and partner roles
 *   (assigned by staff, never self-service) and storefront customers bound
 *   to an operator's storefront (storefront_tenant_id, set by invitation).
 *
 * Applies whatever the provider, account age or earlier dismissals.
 */
export const STANDARD_CUSTOMER_ROLES: readonly string[] = ["operator", "locator", "location_manager", "requestor", "customer"];

export interface CompletionProfile extends ProfileContact {
  role?: string | null;
  storefront_tenant_id?: string | null;
}

export const COMPLETION_COLUMNS = "role, storefront_tenant_id, full_name, email, phone, address, city, state, zip";

/** True when this account must have complete contact details. A missing profile counts as a new customer. */
export function requiresContact(profile: CompletionProfile | null | undefined): boolean {
  if (!profile) return true;
  if (profile.storefront_tenant_id) return false;
  return STANDARD_CUSTOMER_ROLES.includes(profile.role ?? "operator");
}

/** The account may use protected features (exempt, or complete). */
export function contactSatisfied(profile: CompletionProfile | null | undefined, authEmail?: string | null): boolean {
  if (!requiresContact(profile)) return true;
  return isProfileContactComplete({ ...profile, email: profile?.email || authEmail || null });
}

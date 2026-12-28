export type SignupContact = Record<"phone" | "address" | "city" | "state" | "zip", string>;

export const emptyContact: SignupContact = { phone: "", address: "", city: "", state: "", zip: "" };

export function contactProblem(input: Partial<SignupContact> | null | undefined): string | null {
  const contact = input ?? emptyContact;
  const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";
  const phone = clean(contact.phone);
  if (!/^\+?[\d ().-]+$/.test(phone) || !/^1?\d{10}$/.test(phone.replace(/\D/g, ""))) {
    return "Enter a 10-digit phone number, optionally starting with +1.";
  }
  if (!clean(contact.address)) return "Enter your street address.";
  if (!clean(contact.city)) return "Enter your city.";
  if (!clean(contact.state)) return "Enter your state.";
  if (!/^\d{5}(-\d{4})?$/.test(clean(contact.zip))) return "Enter a ZIP code like 01234 or 01234-5678.";
  return null;
}

/** Only provider metadata issued by auth (not editable user_metadata) identifies
 * an eligible native social account. Explicit email/Yahoo identities retain
 * their existing flows even if another provider is linked. */
export function isNativeContactRecoveryUser(user: {
  email?: string | null;
  email_confirmed_at?: string | null;
  app_metadata?: Record<string, unknown> | null;
} | null | undefined): boolean {
  if (!user?.email || !user.email_confirmed_at) return false;
  return isNativeProviderMetadata(user.app_metadata);
}

function isNativeProviderMetadata(meta: Record<string, unknown> | null | undefined): boolean {
  const native = (p: unknown) => typeof p === "string" && ["google", "azure", "microsoft"].includes(p.toLowerCase());
  if (typeof meta?.provider === "string") return native(meta.provider);
  return Array.isArray(meta?.providers) && meta.providers.length > 0 && meta.providers.every(native);
}

export function needsNativeSignupContact(profile: (Partial<SignupContact> & {
  role?: string | null;
  storefront_tenant_id?: string | null;
}) | null | undefined): boolean {
  return !!profile && !profile.storefront_tenant_id &&
    ["operator", "locator", "location_manager", "requestor", "customer"].includes(profile.role ?? "") &&
    !!contactProblem(profile);
}

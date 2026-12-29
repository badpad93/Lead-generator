export type SignupContact = Record<"phone" | "address" | "city" | "state" | "zip", string>;

export const emptyContact: SignupContact = { phone: "", address: "", city: "", state: "", zip: "" };

export interface ContactIssue { field: keyof SignupContact; message: string }

const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";

/** The phone rule every account uses (the wizard checks it on step 1). */
export function validPhone(raw: string): boolean {
  return /^\+?[\d ().-]+$/.test(raw) && /^1?\d{10}$/.test(raw.replace(/\D/g, ""));
}

export const PHONE_MESSAGE = "Enter a 10-digit phone number, optionally starting with +1.";

/** One rule per field, in form order. */
const CONTACT_RULES: Array<[keyof SignupContact, (v: string) => boolean, string]> = [
  ["phone", validPhone, PHONE_MESSAGE],
  ["address", Boolean, "Enter your street address."],
  ["city", Boolean, "Enter your city."],
  ["state", Boolean, "Enter your state."],
  ["zip", (v) => /^\d{5}(-\d{4})?$/.test(v), "Enter a ZIP code like 01234 or 01234-5678."],
];

/** Every missing or malformed contact field and what to fix, in form order. */
export function contactIssues(input: Partial<SignupContact> | null | undefined): ContactIssue[] {
  const contact = input ?? emptyContact;
  return CONTACT_RULES.filter(([field, ok]) => !ok(clean(contact[field]))).map(([field, , message]) => ({ field, message }));
}

/** The first missing or malformed contact field and what to fix, or null. */
export function contactIssue(input: Partial<SignupContact> | null | undefined): ContactIssue | null {
  return contactIssues(input)[0] ?? null;
}

export function contactProblem(input: Partial<SignupContact> | null | undefined): string | null {
  return contactIssue(input)?.message ?? null;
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

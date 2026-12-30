export type SignupContact = Record<"phone" | "address" | "city" | "state" | "zip", string>;

export const emptyContact: SignupContact = { phone: "", address: "", city: "", state: "", zip: "" };

export interface ContactIssue { field: keyof SignupContact; message: string }

const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";

function validPhone(raw: string): boolean {
  return /^\+?[\d ().-]+$/.test(raw) && /^1?\d{10}$/.test(raw.replace(/\D/g, ""));
}

/** One rule per field, in form order. */
const CONTACT_RULES: Array<[keyof SignupContact, (v: string) => boolean, string]> = [
  ["phone", validPhone, "Enter a 10-digit phone number, optionally starting with +1."],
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

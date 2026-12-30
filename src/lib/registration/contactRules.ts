/**
 * S4-01E: the seven contact fields every standard customer account needs,
 * checked the same way in the browser and on the server. Pure module, safe
 * for client components.
 *
 * - Phone: US numbers only, normalized to "(512) 555-0142" (store this form;
 *   toE164() gives "+15125550142" for a future SMS integration).
 * - Names allow letters from any language plus spaces, apostrophes, hyphens
 *   and periods.
 * - State: a US state code (a full state name is accepted and normalized).
 * - ZIP: 12345 or 12345-6789. No external address verification.
 */
import { US_STATES, US_STATE_NAMES } from "@/lib/types";

export type ContactField = "firstName" | "lastName" | "phone" | "address" | "city" | "state" | "zip";
export type RegistrationContact = Record<ContactField, string>;

export interface ContactFieldIssue {
  field: ContactField;
  message: string;
}

export const CONTACT_FIELDS: readonly ContactField[] = ["firstName", "lastName", "phone", "address", "city", "state", "zip"];

export const EMPTY_CONTACT: RegistrationContact = { firstName: "", lastName: "", phone: "", address: "", city: "", state: "", zip: "" };

export const MESSAGES = {
  firstName: "Please enter your first name.",
  lastName: "Please enter your last name.",
  nameChars: "Please use letters, spaces, apostrophes, hyphens or periods.",
  phoneMissing: "Please enter your phone number.",
  phoneInvalid: "Please enter a valid 10-digit phone number.",
  address: "Please enter your street address.",
  city: "Please enter your city.",
  state: "Please choose your state.",
  zip: "Please enter a valid ZIP code, like 12345 or 12345-6789.",
} as const;

const NAME_MAX = 60;
const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}' .\u2019-]*$/u;
const STATE_SET: ReadonlySet<string> = new Set(US_STATES);
const STATE_BY_NAME: ReadonlyMap<string, string> = new Map(
  Object.entries(US_STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code]),
);

const text = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** "(512) 555-0142" for a valid US number (10 digits, or 11 starting with 1), else null. */
export function normalizePhone(raw: unknown): string | null {
  const value = text(raw);
  if (!/^\+?[\d ().-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

/** "+15125550142" for SMS providers, or null. */
export function toE164(raw: unknown): string | null {
  const normalized = normalizePhone(raw);
  return normalized ? `+1${normalized.replace(/\D/g, "")}` : null;
}

export function phoneIssue(raw: unknown): string | null {
  if (!text(raw)) return MESSAGES.phoneMissing;
  return normalizePhone(raw) ? null : MESSAGES.phoneInvalid;
}

/** Two-letter code from a code or a full state name, else null. */
export function normalizeState(raw: unknown): string | null {
  const value = text(raw);
  const upper = value.toUpperCase();
  if (STATE_SET.has(upper)) return upper;
  return STATE_BY_NAME.get(value.toLowerCase()) ?? null;
}

export function normalizeZip(raw: unknown): string | null {
  const value = text(raw);
  if (/^\d{9}$/.test(value)) return `${value.slice(0, 5)}-${value.slice(5)}`;
  return /^\d{5}(-\d{4})?$/.test(value) ? value : null;
}

function nameIssue(raw: unknown, missing: string): string | null {
  const value = text(raw);
  if (!value) return missing;
  return value.length <= NAME_MAX && NAME_RE.test(value) ? null : MESSAGES.nameChars;
}

function sizedIssue(raw: unknown, max: number, missing: string): string | null {
  const value = text(raw);
  return value && value.length <= max ? null : missing;
}

const RULES: Record<ContactField, (v: unknown) => string | null> = {
  firstName: (v) => nameIssue(v, MESSAGES.firstName),
  lastName: (v) => nameIssue(v, MESSAGES.lastName),
  phone: phoneIssue,
  address: (v) => sizedIssue(v, 200, MESSAGES.address),
  city: (v) => sizedIssue(v, 100, MESSAGES.city),
  state: (v) => (normalizeState(v) ? null : MESSAGES.state),
  zip: (v) => (normalizeZip(v) ? null : MESSAGES.zip),
};

/** Every missing or malformed field and what to fix, in form order. */
export function contactFieldIssues(input: Partial<Record<ContactField, unknown>> | null | undefined): ContactFieldIssue[] {
  const source = input ?? {};
  return CONTACT_FIELDS.flatMap((field) => {
    const message = RULES[field](source[field]);
    return message ? [{ field, message }] : [];
  });
}

/** The normalized contact details, or null when any field is missing or malformed. */
export function normalizeContact(input: Partial<Record<ContactField, unknown>> | null | undefined): RegistrationContact | null {
  if (contactFieldIssues(input).length) return null;
  const source = input ?? {};
  return {
    firstName: text(source.firstName),
    lastName: text(source.lastName),
    phone: normalizePhone(source.phone) as string,
    address: text(source.address),
    city: text(source.city),
    state: normalizeState(source.state) as string,
    zip: normalizeZip(source.zip) as string,
  };
}

/** Split the stored full name into first and last (the last word is the last name). */
export function splitFullName(fullName: unknown): { firstName: string; lastName: string } {
  const parts = text(fullName).split(" ").filter(Boolean);
  if (parts.length < 2) return { firstName: parts[0] ?? "", lastName: "" };
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
}

export function fullNameOf(contact: Pick<RegistrationContact, "firstName" | "lastName">): string {
  return `${text(contact.firstName)} ${text(contact.lastName)}`.trim();
}

/** The persisted profile fields the completion rule reads. */
export interface ProfileContact {
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}

/** The profile as form fields (first/last from full_name), for prefill and checks. */
export function contactFromProfile(profile: ProfileContact | null | undefined): RegistrationContact {
  const p: ProfileContact = profile ?? {};
  return {
    ...splitFullName(p.full_name),
    phone: normalizePhone(p.phone) ?? text(p.phone),
    address: text(p.address),
    city: text(p.city),
    state: normalizeState(p.state) ?? text(p.state),
    zip: text(p.zip),
  };
}

/**
 * S4-01E completion rule, on the persisted profile: first and last name,
 * email, phone, street, city, state and ZIP, all present and valid.
 */
export function profileContactIssues(profile: ProfileContact | null | undefined): ContactFieldIssue[] {
  return contactFieldIssues(contactFromProfile(profile));
}

export function isProfileContactComplete(profile: ProfileContact | null | undefined): boolean {
  return !!text(profile?.email) && profileContactIssues(profile).length === 0;
}

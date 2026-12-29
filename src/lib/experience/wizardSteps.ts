import { PHONE_MESSAGE, validPhone } from "@/lib/signupContact";

/**
 * S4-01B: field checks for step 1 of the "Let's Get Started" wizard
 * (name, email, phone, password; the phone moved here from step 2 in
 * S4-01D at the owner's request, with the same rule the server applies).
 * Step 2 reuses the signup contact rules (signupContact.ts) for the
 * address, so the server's requirements are unchanged. Every problem is
 * returned at once so each field can show its own message. Nothing here
 * talks to the server: pressing Continue on step 1 never reveals whether
 * an email already has an account. Pure module.
 */

export type AccountField = "firstName" | "lastName" | "email" | "phone" | "password";
export type AccountFields = Record<AccountField, string>;

export interface FieldIssue<F extends string = string> {
  field: F;
  message: string;
}

export const PASSWORD_MIN_LENGTH = 8;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RULES: Array<[AccountField, (v: string) => boolean, string]> = [
  ["firstName", (v) => v.trim().length > 0, "Please enter your first name"],
  ["lastName", (v) => v.trim().length > 0, "Please enter your last name"],
  ["email", (v) => EMAIL_RE.test(v.trim()), "Please enter a valid email address"],
  ["phone", (v) => validPhone(v.trim()), PHONE_MESSAGE],
  ["password", (v) => v.length >= PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`],
];

export function accountIssues(f: AccountFields): FieldIssue<AccountField>[] {
  return RULES.filter(([field, ok]) => !ok(f[field] ?? "")).map(([field, , message]) => ({ field, message }));
}

export const WIZARD_STEP_TITLES = ["Your account", "About you", "Get started"] as const;

/** Drop the issue for a field the person just changed. */
export function clearIssue<F extends string>(issues: FieldIssue<F>[], field: F): FieldIssue<F>[] {
  return issues.some((i) => i.field === field) ? issues.filter((i) => i.field !== field) : issues;
}

export function issueFor<F extends string>(issues: FieldIssue<F>[], field: F): string | null {
  return issues.find((i) => i.field === field)?.message ?? null;
}

/**
 * S4-01E: the two registration steps (contact details first, then how to
 * sign in) and the email/password checks for the email option on step 2.
 * The contact rules live in registration/contactRules.ts. Every problem is
 * returned at once so each field can show its own message. Pure module.
 */

export type AccountField = "email" | "password";
export type AccountFields = Record<AccountField, string>;

export interface FieldIssue<F extends string = string> {
  field: F;
  message: string;
}

export const PASSWORD_MIN_LENGTH = 8;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RULES: Array<[AccountField, (v: string) => boolean, string]> = [
  ["email", (v) => EMAIL_RE.test(v.trim()), "Please enter a valid email address"],
  ["password", (v) => v.length >= PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`],
];

export function accountIssues(f: AccountFields): FieldIssue<AccountField>[] {
  return RULES.filter(([field, ok]) => !ok(f[field] ?? "")).map(([field, , message]) => ({ field, message }));
}

export const WIZARD_STEP_TITLES = ["Your Information", "Create Your Account"] as const;

/** Drop the issue for a field the person just changed. */
export function clearIssue<F extends string>(issues: FieldIssue<F>[], field: F): FieldIssue<F>[] {
  return issues.some((i) => i.field === field) ? issues.filter((i) => i.field !== field) : issues;
}

export function issueFor<F extends string>(issues: FieldIssue<F>[], field: F): string | null {
  return issues.find((i) => i.field === field)?.message ?? null;
}

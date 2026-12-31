import type { ContactFieldIssue, RegistrationContact } from "@/lib/registration/contactRules";
import type { SignupIntent } from "@/lib/experience/returnPath";

/**
 * S4-01E browser calls for the two registration steps. The contact details
 * go to the server only (never the URL or browser storage); the server
 * keeps them behind an httpOnly reference for this browser.
 */

export const SAVE_FAILED = "We couldn't save your information. Please try again.";
export const EXPIRED = "Your registration session has expired. Please enter your information again.";
export const CREATE_FAILED = "We couldn't create your account. Please try again.";

export type PendingState =
  | { state: "pending"; contact: RegistrationContact; next: string | null }
  | { state: "none" | "expired" | "completed" | "error" };

export async function loadPending(): Promise<PendingState> {
  try {
    const res = await fetch("/api/registration", { cache: "no-store" });
    const data = (await res.json()) as PendingState;
    return res.ok ? data : { state: "error" };
  } catch {
    return { state: "error" };
  }
}

export interface StepOneContext {
  role: string;
  intent: SignupIntent;
  rep: string | null;
  storefront: string | null;
}

export type SaveResult = { ok: true } | { ok: false; error: string; issues?: ContactFieldIssue[] };

export async function saveContact(c: RegistrationContact, ctx: StepOneContext): Promise<SaveResult> {
  try {
    const res = await fetch("/api/registration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        first_name: c.firstName, last_name: c.lastName, phone: c.phone, address: c.address, city: c.city, state: c.state, zip: c.zip,
        role: ctx.role, intent: ctx.intent.intent, next: ctx.intent.next, rep: ctx.rep ?? "", storefront_slug: ctx.storefront,
      }),
    });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => ({}))) as { error?: string; issues?: ContactFieldIssue[] };
    return { ok: false, error: data.issues?.length ? "" : data.error || SAVE_FAILED, issues: data.issues };
  } catch {
    return { ok: false, error: SAVE_FAILED };
  }
}

export type CreateResult = { ok: true } | { ok: false; code: "ACCOUNT_EXISTS" | "REGISTRATION_EXPIRED" | "OTHER"; error: string };

export async function createEmailAccount(email: string, password: string): Promise<CreateResult> {
  try {
    const res = await fetch("/api/auth/signup-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    const code = data.code === "ACCOUNT_EXISTS" || data.code === "REGISTRATION_EXPIRED" ? data.code : "OTHER";
    return { ok: false, code, error: data.error || CREATE_FAILED };
  } catch {
    return { ok: false, code: "OTHER", error: CREATE_FAILED };
  }
}

/** Messages for ?notice= and ?error= on /signup (set by the server flows; no personal data). */
const NOTICES: Record<string, string> = {
  expired: EXPIRED,
  "no-account": "Let's create your account first. Enter your information below, then choose how you'd like to sign in.",
};
const PROVIDER_ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled. Choose how you'd like to sign in.",
  provider_unavailable: "That sign-in option isn't available right now. Please choose another.",
  unverified_email: "We couldn't confirm a verified email address with that sign-in. Please choose another way to sign in.",
  save_failed: CREATE_FAILED,
  exchange: "That sign-in didn't complete. Please try again.",
  id_token: "That sign-in didn't complete. Please try again.",
  not_configured: "That sign-in option isn't available right now. Please choose another.",
};

export function noticeMessage(notice: string | null): string | null {
  return (notice && NOTICES[notice]) || null;
}

export function providerErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return PROVIDER_ERRORS[code] ?? "Something went wrong. Please try again.";
}

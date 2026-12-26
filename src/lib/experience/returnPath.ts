import { safeRedirectPath } from "@/lib/safeRedirect";
import { sanitizeInterests, type InterestKey } from "./interests";
import { serviceBySlug } from "./services";

/**
 * Intent preservation through signup, verification, OAuth and onboarding.
 * `intent` is a service slug (where the visitor came from), `next` the
 * page to return to once the account is ready. Both are untrusted input:
 * next is always reduced to a same-origin path. Pure module.
 */
export const INTENT_STORAGE_KEY = "vc_signup_intent";

export interface SignupIntent {
  intent: string | null;
  next: string | null;
}

export function signupHref(intent?: string | null, next?: string | null): string {
  const p = new URLSearchParams();
  if (intent) p.set("intent", intent);
  if (next) p.set("next", next);
  const q = p.toString();
  return q ? `/signup?${q}` : "/signup";
}

function knownIntent(v: unknown): string | null {
  return typeof v === "string" && serviceBySlug(v) ? v : null;
}

function safeNext(v: unknown): string | null {
  return typeof v === "string" && v ? safeRedirectPath(v, "") || null : null;
}

/** Normalize intent + next from query params or stored metadata. */
export function readIntent(raw: { intent?: unknown; next?: unknown } | null | undefined): SignupIntent {
  const intent = knownIntent(raw?.intent);
  const fallback = intent ? (serviceBySlug(intent)?.next ?? null) : null;
  return { intent, next: safeNext(raw?.next) ?? fallback };
}

/** Interests to preselect for the visitor's entry point. */
export function preselectedInterests(intent: string | null, stored?: unknown): InterestKey[] {
  const saved = sanitizeInterests(stored);
  if (saved.length) return saved;
  return serviceBySlug(intent)?.interests ?? [];
}

/** Where to go after onboarding: the preserved destination, else home. */
export function afterOnboarding(intent: SignupIntent): string {
  return intent.next ?? "/dashboard";
}

/** Keep intent across the OAuth round trip (read back by the auth callback). */
export function storeIntent(intent: SignupIntent): void {
  try {
    if (intent.intent || intent.next) localStorage.setItem(INTENT_STORAGE_KEY, JSON.stringify(intent));
  } catch {
    // Storage unavailable (private mode): the account still works, it just
    // lands on the default home.
  }
}

export function consumeStoredIntent(): SignupIntent {
  try {
    const raw = localStorage.getItem(INTENT_STORAGE_KEY);
    if (raw) localStorage.removeItem(INTENT_STORAGE_KEY);
    return readIntent(raw ? JSON.parse(raw) : null);
  } catch {
    return { intent: null, next: null };
  }
}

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

/**
 * Sign-in, signup and verification screens are never a destination: sending
 * someone back to one after they finish would loop them through the flow.
 */
const AUTH_FLOW_PATHS = [
  "/login", "/signup", "/join", "/auth", "/check-email", "/verify-email", "/verify-email-required",
  "/resend-verification", "/forgot-password", "/reset-password",
];

export function isAuthFlowPath(path: string): boolean {
  const pathname = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return AUTH_FLOW_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** A same-origin destination that is not part of the sign-in flow, or null. */
export function safeDestination(v: unknown): string | null {
  const path = typeof v === "string" && v ? safeRedirectPath(v, "") || null : null;
  return path && !isAuthFlowPath(path) ? path : null;
}

const safeNext = safeDestination;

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

/** Read the stored intent without clearing it (the callback consumes it later). */
export function peekStoredIntent(): SignupIntent {
  try {
    const raw = localStorage.getItem(INTENT_STORAGE_KEY);
    return readIntent(raw ? JSON.parse(raw) : null);
  } catch {
    return { intent: null, next: null };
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

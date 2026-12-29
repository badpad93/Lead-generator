/**
 * When a signed-in person should see "What brings you to Vending
 * Connector?" before continuing. Only new accounts that have not answered
 * yet or skipped it; never storefront customers, staff or partner
 * accounts, and never a blocking requirement (the welcome page can always
 * be skipped, and a skip is remembered across devices).
 * Pure module, safe for client components.
 */
import { STAFF_ROLES } from "@/lib/capabilities/model";

/** Accounts older than this are existing customers: no interruption. */
export const ONBOARDING_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const SKIP_ROLES = new Set(["customer", "admin", "placement_partner", "manufacturer_partner", ...STAFF_ROLES]);

interface SessionUserLike {
  created_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

interface ProfileLike {
  role?: string | null;
  storefront_tenant_id?: string | null;
}

function isRecent(createdAt: string | null | undefined, now: number): boolean {
  const t = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(t) && now - t < ONBOARDING_WINDOW_MS;
}

function exempt(profile: ProfileLike | null | undefined): boolean {
  const p = profile ?? {};
  return !!p.storefront_tenant_id || SKIP_ROLES.has(p.role ?? "");
}

export function shouldOnboard(user: SessionUserLike | null | undefined, profile: ProfileLike | null | undefined, now = Date.now()): boolean {
  const meta = user?.user_metadata ?? {};
  if (!user || meta.onboarding_completed_at || meta.onboarding_skipped_at || exempt(profile)) return false;
  return isRecent(user.created_at, now);
}

export function welcomeHref(next?: string | null, intent?: string | null): string {
  const q = new URLSearchParams();
  if (next && next !== "/dashboard") q.set("next", next);
  if (intent) q.set("intent", intent);
  const s = q.toString();
  return s ? `/welcome?${s}` : "/welcome";
}

/**
 * S4-01B: a person on their way somewhere specific goes straight there; the
 * optional welcome question is only for someone landing on the home page.
 */
export function hasSpecificDestination(redirect: string): boolean {
  const path = redirect.split(/[?#]/)[0].replace(/\/+$/, "");
  return path !== "" && path !== "/dashboard";
}

/** Where to send someone who just signed in. `redirect` is already a safe path. */
export function afterSignIn(
  user: SessionUserLike | null | undefined,
  profile: ProfileLike | null | undefined,
  redirect: string,
  intent?: string | null,
): string {
  if (redirect.startsWith("/welcome") || hasSpecificDestination(redirect) || !shouldOnboard(user, profile)) return redirect;
  return welcomeHref(redirect, intent);
}

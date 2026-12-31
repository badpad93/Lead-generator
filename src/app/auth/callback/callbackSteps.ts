import type { Session } from "@supabase/supabase-js";
import { createBrowserClient } from "@/lib/supabase";
import { consumeInviteToken } from "@/lib/auth";
import { safeDestination } from "@/lib/experience/returnPath";

/**
 * Steps of /auth/callback, kept small and testable. The callback never
 * collects contact details any more (S4-01E): an account without them is
 * sent to /complete-account by the proxy when it opens a protected page.
 */

type Client = ReturnType<typeof createBrowserClient>;
export interface CallbackProfile { role?: string | null; storefront_tenant_id?: string | null }

/** An auth error in the query (PKCE) or the fragment (implicit flow). */
export function authErrorFrom(search: URLSearchParams, hash: string): string | null {
  const fromHash = hash ? new URLSearchParams(hash.replace(/^#/, "")) : null;
  return search.get("error_description") || search.get("error") || fromHash?.get("error_description") || fromHash?.get("error") || null;
}

/**
 * A first-time social sign-in that Supabase Auth refused to turn into an
 * account: the Before User Created hook, or (if the owner also switches off
 * public sign-ups) Auth's own "Signups not allowed" refusal.
 */
export function isRegistrationRequired(message: string): boolean {
  return /registration required|signups not allowed/i.test(message);
}

/**
 * Where a first-time social sign-in goes: registration Step 1 with the
 * destination kept. Storefront enrollment is invitation-only, so a branded
 * sign-in is told to ask the operator instead.
 */
export function registrationRequiredHref(next: string | null, storefront: string | null): string {
  if (storefront) {
    const q = new URLSearchParams({ storefront, error: "We couldn't find an account for that sign-in. Ask your operator for an invite link." });
    return `/login?${q.toString()}`;
  }
  const dest = safeDestination(next);
  return dest ? `/signup?notice=no-account&next=${encodeURIComponent(dest)}` : "/signup?notice=no-account";
}

async function fromCode(client: Client, code: string | null): Promise<Session | null> {
  if (!code) return null;
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  return !error && data.session ? data.session : null;
}

/** Implicit-flow tokens (the server sign-in links): set the session and clear the fragment. */
async function fromHash(client: Client): Promise<Session | null> {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const access = hash.get("access_token");
  const refresh = hash.get("refresh_token");
  if (!access || !refresh) return null;
  const { data, error } = await client.auth.setSession({ access_token: access, refresh_token: refresh });
  if (error) throw new Error(error.message || "Failed to complete sign-in.");
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return data.session;
}

async function fromCookie(client: Client): Promise<Session | null> {
  for (let i = 0; i < 5; i++) {
    const { data } = await client.auth.getSession();
    if (data.session) return data.session;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

/** PKCE code, then fragment tokens, then a session already set by the server. */
export async function establishSession(client: Client, code: string | null): Promise<Session | null> {
  return (await fromCode(client, code)) ?? (await fromHash(client)) ?? (await fromCookie(client));
}

/** Loads (and for a brand-new account, creates) the profile. Null when unavailable. */
export async function loadProfile(session: Session): Promise<CallbackProfile | null> {
  try {
    const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${session.access_token}` } });
    return res.ok ? ((await res.json()) as CallbackProfile) : null;
  } catch {
    return null;
  }
}

async function postWithSession(url: string, session: Session, body?: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function claimByEmail(session: Session): Promise<string | null> {
  try {
    const res = await postWithSession("/api/storefront/enrollment/claim-by-email", session);
    if (!res.ok) return null;
    const claimed = (await res.json().catch(() => ({}))) as { tenant_slug?: string | null };
    return claimed.tenant_slug ? `/coffee/o/${claimed.tenant_slug}` : null;
  } catch {
    return null;
  }
}

async function consumeToken(session: Session, token: string, profile: CallbackProfile | null): Promise<string> {
  // An account linked to a tenant already: the invite page explains same/different tenant.
  if (profile?.storefront_tenant_id) return `/coffee/invite/${token}`;
  try {
    const res = await postWithSession("/api/storefront/enrollment/consume", session, { token });
    if (!res.ok) return `/coffee/invite/${token}`;
    const consumed = (await res.json().catch(() => ({}))) as { tenant_slug?: string | null };
    return consumed.tenant_slug ? `/coffee/o/${consumed.tenant_slug}` : "/dashboard";
  } catch {
    return `/coffee/invite/${token}`;
  }
}

/** Storefront invitations (stashed token, or claimed by the verified email). Unchanged behaviour. */
export async function inviteDestination(session: Session, profile: CallbackProfile | null): Promise<string | null> {
  const token = consumeInviteToken();
  return token ? consumeToken(session, token, profile) : claimByEmail(session);
}

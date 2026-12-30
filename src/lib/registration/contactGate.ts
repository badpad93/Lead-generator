import type { NextRequest } from "next/server";
import { createClient, type User } from "@supabase/supabase-js";
import { COMPLETION_COLUMNS, contactSatisfied, type CompletionProfile } from "./completionRule";
import { signValue, verifySignedValue } from "./serverKeys";

/**
 * S4-01E enforcement: an account that must have contact details and does
 * not is kept to the completion page and the open pages (sign-in, sign-out,
 * recovery, verification, legal, public). Pages are gated in the proxy,
 * customer APIs with contactRequiredResponse() (contactGateApi.ts), both
 * from the persisted profile. A satisfied check is cached for ten minutes
 * in a signed, httpOnly cookie bound to the user id; an unsatisfied or
 * failed check is never cached, and a lookup failure never grants access.
 */

export const CONTACT_COOKIE = "vc_contact";
export const CONTACT_TTL_SECONDS = 600;
export const COMPLETE_ACCOUNT_PATH = "/complete-account";
const PURPOSE = "contact-gate";

/** Signed "contact satisfied" marker for this user until `now + TTL`. */
export function contactCookieValue(userId: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + CONTACT_TTL_SECONDS;
  return signValue(PURPOSE, `${userId}.${exp}`);
}

export function contactCookieValid(value: string | undefined, userId: string, now = Date.now()): boolean {
  const payload = verifySignedValue(PURPOSE, value);
  if (!payload) return false;
  const dot = payload.lastIndexOf(".");
  return payload.slice(0, dot) === userId && Number(payload.slice(dot + 1)) > Math.floor(now / 1000);
}

export const contactCookieOptions = (secure: boolean, maxAge = CONTACT_TTL_SECONDS) =>
  ({ httpOnly: true, secure, sameSite: "lax" as const, path: "/", maxAge });

/** Pages an incomplete account may still open (besides public pages, which never reach the gate). */
const OPEN_PREFIXES = [COMPLETE_ACCOUNT_PATH, "/auth/", "/logout", "/reset-password", "/verify-email", "/check-email", "/resend-verification", "/support", "/contact"];

export function isOpenForIncomplete(pathname: string): boolean {
  return OPEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`));
}

export type GateResult = { satisfied: true; stamp: boolean } | { satisfied: false };

export type ProfileLoader = (userId: string) => Promise<CompletionProfile | null>;

/** Cookie first, then the profile. Throws on lookup failure (callers must not grant access). */
export async function checkContact(cookie: string | undefined, userId: string, authEmail: string | null, load: ProfileLoader): Promise<GateResult> {
  if (contactCookieValid(cookie, userId)) return { satisfied: true, stamp: false };
  const profile = await load(userId);
  return contactSatisfied(profile, authEmail) ? { satisfied: true, stamp: true } : { satisfied: false };
}

export function completeAccountUrl(req: NextRequest): URL {
  const url = new URL(COMPLETE_ACCOUNT_PATH, req.url);
  const next = req.nextUrl.pathname + req.nextUrl.search;
  if (next !== "/" && !next.startsWith(COMPLETE_ACCOUNT_PATH)) url.searchParams.set("next", next);
  return url;
}

/** Profile read for the proxy, with its own service client (keeps the proxy bundle free of CRM code). */
async function loadProfileForProxy(userId: string): Promise<CompletionProfile | null> {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await admin.from("profiles").select(COMPLETION_COLUMNS).eq("id", userId).maybeSingle();
  if (error) throw new Error("profile read failed");
  return (data as CompletionProfile | null) ?? null;
}

/**
 * The proxy's page gate: where an incomplete account goes (null: continue)
 * and a fresh "satisfied" cookie when one was resolved. A failed lookup is
 * treated as incomplete: the completion page offers a retry, never access.
 */
export async function proxyContactGate(req: NextRequest, user: Pick<User, "id" | "email">): Promise<{ redirect: URL | null; stamp: string | null }> {
  if (isOpenForIncomplete(req.nextUrl.pathname)) return { redirect: null, stamp: null };
  const result = await checkContact(req.cookies.get(CONTACT_COOKIE)?.value, user.id, user.email ?? null, loadProfileForProxy)
    .catch(() => ({ satisfied: false }) as const);
  if (!result.satisfied) return { redirect: completeAccountUrl(req), stamp: null };
  return { redirect: null, stamp: result.stamp ? contactCookieValue(user.id) : null };
}

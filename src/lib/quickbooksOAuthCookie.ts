import { createHmac, randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isConfirmedAllowlistedAdmin } from "@/lib/adminAuth";
import { safeEqual } from "@/lib/safeCompare";

/**
 * QuickBooks OAuth `state` binding (SEC-04).
 *
 * The admin-only start route mints a random state, stores it in a short-lived
 * httpOnly / Secure / SameSite=Lax cookie scoped to /api/quickbooks/oauth,
 * bound to the admin's user id and to an explicit "replace the connected
 * company" flag, and HMAC-signed with QB_CLIENT_SECRET so it cannot be
 * edited. The callback accepts the OAuth result only when the query `state`
 * matches the cookie (constant time), the cookie is unexpired and correctly
 * signed, and the browser still carries the same admin's session.
 */

export const QB_OAUTH_COOKIE = "qb_oauth_state";
export const QB_OAUTH_COOKIE_PATH = "/api/quickbooks/oauth";
export const QB_OAUTH_TTL_SECONDS = 10 * 60;

export interface QbOAuthStatePayload {
  state: string;
  userId: string;
  replace: boolean;
  expiresAt: number;
}

function signingKey(): string | null {
  return process.env.QB_CLIENT_SECRET || null;
}

function sign(body: string, key: string): string {
  return createHmac("sha256", key).update(`qb-oauth-state:${body}`).digest("hex");
}

/** Mint a state + signed cookie value. Returns null when QuickBooks is not configured. */
export function mintQbOAuthState(userId: string, replace: boolean, now = Date.now()): { state: string; cookieValue: string } | null {
  const key = signingKey();
  if (!key) return null;
  const state = randomUUID();
  const body = [state, userId, replace ? "1" : "0", String(now + QB_OAUTH_TTL_SECONDS * 1000)].join(".");
  return { state, cookieValue: `${body}.${sign(body, key)}` };
}

function verifiedParts(value: string, key: string): string[] | null {
  const parts = value.split(".");
  if (parts.length !== 5) return null;
  const body = parts.slice(0, 4).join(".");
  return safeEqual(parts[4], sign(body, key)) ? parts.slice(0, 4) : null;
}

function toPayload([state, userId, replace, exp]: string[], now: number): QbOAuthStatePayload | null {
  const expiresAt = Number(exp);
  if (!(expiresAt > now)) return null; // also rejects NaN
  if (!state || !userId || !["0", "1"].includes(replace)) return null;
  return { state, userId, replace: replace === "1", expiresAt };
}

/** Parse and authenticate a cookie value. Null if missing, malformed, tampered or expired. */
export function readQbOAuthCookie(value: string | undefined | null, now = Date.now()): QbOAuthStatePayload | null {
  const key = signingKey();
  if (!key || !value) return null;
  const parts = verifiedParts(value, key);
  return parts ? toPayload(parts, now) : null;
}

/** Constant-time check of the callback's `state` query value against the cookie. */
export function stateMatches(cookie: QbOAuthStatePayload, queryState: string | null): boolean {
  if (!queryState) return false;
  return safeEqual(cookie.state, queryState);
}

export function setQbOAuthCookie(res: NextResponse, cookieValue: string): void {
  res.cookies.set(QB_OAUTH_COOKIE, cookieValue, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: QB_OAUTH_COOKIE_PATH,
    maxAge: QB_OAUTH_TTL_SECONDS,
  });
}

export function clearQbOAuthCookie(res: NextResponse): void {
  res.cookies.set(QB_OAUTH_COOKIE, "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: QB_OAUTH_COOKIE_PATH,
    maxAge: 0,
  });
}

/**
 * Administrator status for a session user id, from server-side data only
 * (profile role via service role, or the auth record's email allowlist).
 * Mirrors getAdminUserId's rules for callers that only have a cookie session.
 */
export async function isAdminUserId(userId: string): Promise<boolean> {
  try {
    const { data: profile } = await supabaseAdmin.from("profiles").select("role").eq("id", userId).maybeSingle();
    if ((profile as { role?: string } | null)?.role === "admin") return true;
    const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
    // SEC-11 / B2: the legacy allowlist counts only for a confirmed email,
    // and not at all once ADMIN_EMAIL_FALLBACK=disabled.
    return !!data?.user && isConfirmedAllowlistedAdmin(data.user);
  } catch (e) {
    console.error("[qb-oauth] admin check failed:", e instanceof Error ? e.message : String(e));
    return false;
  }
}

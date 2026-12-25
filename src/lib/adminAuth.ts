import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabaseAdmin";

// Legacy bootstrap allowlist. Phase 0A keeps it (removing it could lock
// out the owner account if its profile role is not 'admin'); it is
// honoured only for confirmed emails.
//
// Owner decision B2 (Phase 0B) — staged removal:
//   1. Owner confirms their profile role is 'admin' (read-only check in
//      the Phase 0B runbook).
//   2. Set ADMIN_EMAIL_FALLBACK=disabled in Vercel. The list then grants
//      nothing; admin comes from the database role only. Re-enabling is
//      an instant, safe fallback if anyone is locked out.
//   3. After a clean period with no "[admin-allowlist]" warnings, delete
//      this list and the switch in a follow-up change.
const ADMIN_EMAILS = [
  "james@apexaivending.com",
  "jamespadden93x@gmail.com",
];

/** B2 switch: the email allowlist applies unless ADMIN_EMAIL_FALLBACK=disabled. */
export function adminEmailFallbackEnabled(): boolean {
  return (process.env.ADMIN_EMAIL_FALLBACK ?? "").trim().toLowerCase() !== "disabled";
}

function isListed(email: string | null | undefined): boolean {
  return !!email && adminEmailFallbackEnabled() && ADMIN_EMAILS.includes(email.toLowerCase());
}

/**
 * Check if the authenticated user is an admin.
 * Returns the user ID if admin, null otherwise.
 */
export async function getAdminUserId(req: NextRequest): Promise<string | null> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.replace("Bearer ", "");
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return null;

  // Database role first: this is the only source of admin once the
  // legacy allowlist is retired (B2).
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role === "admin") {
    return user.id;
  }

  // Legacy allowlist. SEC-11: only for a CONFIRMED email, so an unverified
  // account created with an allowlisted address can never inherit admin.
  // B2: log every grant that depends on the list alone (user id only), so
  // the owner can see whether anything still relies on it before removal.
  if (isConfirmedAllowlistedAdmin(user)) {
    console.warn(`[admin-allowlist] admin granted by the legacy email allowlist only (user ${user.id}); profile role is not admin`);
    return user.id;
  }

  return null;
}

/** Read-only view for tests. */
export const ADMIN_EMAIL_ALLOWLIST: readonly string[] = ADMIN_EMAILS;

/** True when the auth user's email is allowlisted AND confirmed. */
export function isConfirmedAllowlistedAdmin(user: {
  email?: string | null;
  email_confirmed_at?: string | null;
}): boolean {
  if (!user.email || !user.email_confirmed_at) return false;
  return isListed(user.email);
}

/**
 * Check admin status by profile ID (for client-side usage via API).
 */
export async function isAdminByEmail(email: string): Promise<boolean> {
  return isListed(email);
}

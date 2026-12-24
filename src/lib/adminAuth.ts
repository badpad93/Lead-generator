import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabaseAdmin";

// Legacy bootstrap allowlist. Phase 0A keeps it (removing it could lock
// out the owner account if its profile role is not 'admin'); it is
// honoured only for confirmed emails. Remove once staff roles are
// backfilled (owner action / Phase 3).
const ADMIN_EMAILS = [
  "james@apexaivending.com",
  "jamespadden93x@gmail.com",
];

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

  // Check email against admin list. SEC-11: only for a CONFIRMED email,
  // so an unverified account created with an allowlisted address can
  // never inherit admin. (The legacy /api/auth/signup route that created
  // pre-confirmed accounts for any address has been removed.)
  if (isConfirmedAllowlistedAdmin(user)) {
    return user.id;
  }

  // Check profile role in database
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role === "admin") {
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
  return ADMIN_EMAILS.includes(user.email.toLowerCase());
}

/**
 * Check admin status by profile ID (for client-side usage via API).
 */
export async function isAdminByEmail(email: string): Promise<boolean> {
  return ADMIN_EMAILS.includes(email.toLowerCase());
}

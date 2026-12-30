import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * S4-01E: find an auth account by email. Uses the service-role
 * auth_user_id_by_email() function (one indexed lookup); falls back to
 * paging through the admin user list when the migration is not applied
 * yet, instead of the first-page-only scan used before.
 */
const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

async function scanUsers(email: string): Promise<string | null> {
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error) throw new Error(`user lookup failed: ${error.status ?? "unknown"}`);
    const users = data?.users ?? [];
    const hit = users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (hit) return hit.id;
    if (users.length < PAGE_SIZE) return null;
  }
  return null;
}

export async function findAuthUserIdByEmail(rawEmail: string): Promise<string | null> {
  const email = rawEmail.trim().toLowerCase();
  if (!email) return null;
  const { data, error } = await supabaseAdmin.rpc("auth_user_id_by_email", { p_email: email });
  if (!error) return typeof data === "string" && data ? data : null;
  return scanUsers(email);
}

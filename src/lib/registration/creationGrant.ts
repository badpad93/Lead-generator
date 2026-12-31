import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * S4-01E: every server-side account creation runs inside a single-use
 * creation grant for that email. The Before User Created hook allows a new
 * user only with an open grant (enforce mode), so these calls keep working
 * if Supabase Auth ever runs the hook for the admin API too. Tested against
 * supabase/gotrue v2.186.0: the admin API does not run the hook today, so
 * the callers (which check the pending registration first) are the gate.
 *
 * The grant is closed as soon as the call returns, so it can never be used
 * by any other creation path. A grant failure never blocks the call: the
 * admin API is not hooked, and a missing grant fails closed only there.
 */
export type GrantPurpose = "registration" | "guest_checkout" | "staff";

async function openGrant(email: string, purpose: GrantPurpose, pendingId: string | null): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("auth_creation_grants")
    .insert({ email, purpose, pending_registration_id: pendingId })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[creation-grant] could not issue grant:", error?.code ?? "unknown");
    return null;
  }
  return (data as { id: string }).id;
}

async function closeGrant(id: string | null): Promise<void> {
  if (!id) return;
  const { error } = await supabaseAdmin
    .from("auth_creation_grants")
    .update({ consumed_at: new Date().toISOString() })
    .eq("id", id)
    .is("consumed_at", null);
  if (error) console.error("[creation-grant] could not close grant:", error.code ?? "unknown");
}

const quietly = <T>(work: Promise<T>, fallback: T): Promise<T> =>
  work.catch((e) => {
    console.error("[creation-grant] grant store unavailable:", e instanceof Error ? e.name : "unknown");
    return fallback;
  });

export async function withCreationGrant<T>(
  email: string,
  purpose: GrantPurpose,
  pendingId: string | null,
  create: () => Promise<T>,
): Promise<T> {
  const id = await quietly(openGrant(email.trim().toLowerCase(), purpose, pendingId), null);
  try {
    return await create();
  } finally {
    await quietly(closeGrant(id), undefined);
  }
}

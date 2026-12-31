import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { captureSignupLead, type SignupLeadInput } from "@/lib/signupLead";
import { COMPLETION_COLUMNS, contactSatisfied, requiresContact, type CompletionProfile } from "./completionRule";

/**
 * S4-01E §18: the account never depends on the CRM. When the lead write
 * fails, a marker goes on the auth user's app_metadata (not user-editable)
 * and a later authenticated page load retries it. The lead write fills only
 * missing fields on an existing lead (one lead per email), so a retry never
 * reassigns a lead or sends a second welcome.
 *
 * Because sales_leads has no unique email constraint, two writes running at
 * the same moment could each insert a lead. Every write therefore runs under
 * a short per-account lease (public.claim_crm_sync_lease, one atomic
 * statement), so only one write per account can be in progress.
 */
const MARKER = "crm_sync_pending";
const LEASE_SECONDS = 60;

type Lease = "held" | "busy" | "unavailable";

async function claimLease(userId: string): Promise<Lease> {
  const { data, error } = await supabaseAdmin.rpc("claim_crm_sync_lease", { p_user_id: userId, p_seconds: LEASE_SECONDS });
  if (error) {
    console.error("[crm-sync] lease unavailable:", error.code ?? "unknown");
    return "unavailable";
  }
  return data === true ? "held" : "busy";
}

async function releaseLease(userId: string): Promise<void> {
  const { error } = await supabaseAdmin.from("crm_sync_leases").delete().eq("user_id", userId);
  if (error) console.error("[crm-sync] lease not released:", error.code ?? "unknown");
}

export async function setCrmSyncPending(userId: string, pending: boolean): Promise<void> {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    app_metadata: { [MARKER]: pending ? new Date().toISOString() : null },
  });
  if (error) console.error("[crm-sync] marker not updated:", error.status ?? "unknown");
}

/** One lead write; true when it succeeded. Never throws. */
async function writeLead(input: SignupLeadInput): Promise<{ created: boolean; ok: boolean }> {
  const result = await captureSignupLead(input).catch(() => ({ created: false, failed: true }));
  return { created: result.created, ok: !result.failed };
}

/**
 * Registration and completion: write the lead now. If another write for the
 * account is in progress, or this one fails, record it for a retry. When the
 * lease itself cannot be checked, the single registration write still goes
 * ahead (the retry path, which can run concurrently, always needs the lease).
 */
export async function captureWithRetry(userId: string, input: SignupLeadInput): Promise<{ created: boolean; ok: boolean }> {
  const lease = await claimLease(userId).catch((): Lease => "unavailable");
  if (lease === "busy") {
    await setCrmSyncPending(userId, true).catch(() => undefined);
    return { created: false, ok: false };
  }
  const result = await writeLead(input);
  if (lease === "held") await releaseLease(userId).catch(() => undefined);
  if (!result.ok) await setCrmSyncPending(userId, true).catch(() => undefined);
  return result;
}

export function profileLeadInput(profile: CompletionProfile, email: string): SignupLeadInput {
  return {
    email,
    fullName: profile.full_name ?? "",
    phone: profile.phone,
    address: profile.address,
    city: profile.city,
    state: profile.state,
    zip: profile.zip,
    role: profile.role ?? "operator",
    channel: "account_completion",
  };
}

/** Only standard customers with a sales lead (storefront customers are the operator's, not leads). */
export function hasSalesLead(profile: CompletionProfile): boolean {
  return requiresContact(profile) && profile.role !== "customer";
}

type RetryUser = Pick<User, "id" | "email" | "app_metadata">;

const hasMarker = (user: RetryUser) => Boolean(user.app_metadata?.[MARKER]);

/** Nothing to send: not a sales lead, or the details are not complete yet (completion syncs them). */
const nothingToSync = (profile: CompletionProfile, email: string) => !hasSalesLead(profile) || !contactSatisfied(profile, email);

/** Retries a failed CRM write for a complete account, under the lease. Never throws. */
export async function retryPendingCrmSync(user: RetryUser, profile: CompletionProfile | null): Promise<void> {
  if (!hasMarker(user) || !user.email || !profile) return;
  if (nothingToSync(profile, user.email)) return setCrmSyncPending(user.id, false).catch(() => undefined);
  if ((await claimLease(user.id).catch((): Lease => "unavailable")) !== "held") return;
  const result = await writeLead(profileLeadInput(profile, profile.email || user.email));
  await releaseLease(user.id).catch(() => undefined);
  if (result.ok) await setCrmSyncPending(user.id, false).catch(() => undefined);
}

/**
 * For routes every signed-in page calls: a no-op unless the marker is set
 * (read from the already-verified user, so no extra query in the usual case).
 */
export async function retryCrmSyncFor(user: RetryUser): Promise<void> {
  if (!hasMarker(user)) return;
  const { data } = await supabaseAdmin.from("profiles").select(COMPLETION_COLUMNS).eq("id", user.id).maybeSingle();
  await retryPendingCrmSync(user, (data as CompletionProfile | null) ?? null);
}

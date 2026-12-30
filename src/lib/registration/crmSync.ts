import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { captureSignupLead, type SignupLeadInput } from "@/lib/signupLead";
import { contactSatisfied, requiresContact, type CompletionProfile } from "./completionRule";

/**
 * S4-01E §18: the account never depends on the CRM. When the lead write
 * fails, a marker goes on the auth user's app_metadata (not user-editable)
 * and the next profile load retries it. The lead write is idempotent (one
 * lead per email; only missing fields are filled), so a retry can never
 * duplicate a lead, reassign it or send a second welcome.
 */
const MARKER = "crm_sync_pending";

export async function setCrmSyncPending(userId: string, pending: boolean): Promise<void> {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    app_metadata: { [MARKER]: pending ? new Date().toISOString() : null },
  });
  if (error) console.error("[crm-sync] marker not updated:", error.status ?? "unknown");
}

/** Write the lead; on failure (result or exception) record it for a retry. Never throws. */
export async function captureWithRetry(userId: string, input: SignupLeadInput): Promise<{ created: boolean; ok: boolean }> {
  const result = await captureSignupLead(input).catch(() => ({ created: false, failed: true }));
  if (result.failed) await setCrmSyncPending(userId, true).catch(() => undefined);
  return { created: result.created, ok: !result.failed };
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

/** Nothing to send: not a sales lead, or the details are not complete yet (completion syncs them). */
const nothingToSync = (profile: CompletionProfile, email: string) => !hasSalesLead(profile) || !contactSatisfied(profile, email);

/** Called on profile load: retries a failed CRM write for a complete account. Never throws. */
export async function retryPendingCrmSync(user: RetryUser, profile: CompletionProfile | null): Promise<void> {
  if (!user.app_metadata?.[MARKER] || !user.email || !profile) return;
  if (nothingToSync(profile, user.email)) return setCrmSyncPending(user.id, false).catch(() => undefined);
  const result = await captureSignupLead(profileLeadInput(profile, profile.email || user.email)).catch(() => ({ failed: true }));
  if (!result.failed) await setCrmSyncPending(user.id, false).catch(() => undefined);
}

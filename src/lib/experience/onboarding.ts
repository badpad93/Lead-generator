/**
 * Server side of interest onboarding. Saves what the customer wants on the
 * auth user's metadata, notes it on their CRM lead, and, only for a brand
 * new account still on the default operator role, moves them to the
 * self-service account type that fits (e.g. a workplace wanting coffee).
 *
 * Interests never grant access: the only role changes possible are the
 * SEC-09 self-service ones, and a locator always starts pending approval.
 * Server only.
 */
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyLocatorApplication, recordLeadInterests } from "@/lib/signupLead";
import { INTERESTS, type InterestKey } from "./interests";
import { roleChangeFor, type ProfileRow } from "./onboardingRules";

export interface OnboardingResult {
  interests: InterestKey[];
  role: string | null;
  roleChanged: boolean;
}

async function applyRole(user: User, p: ProfileRow, role: string): Promise<boolean> {
  const updates: Record<string, string> = { role };
  if (role === "locator") updates.locator_status = "pending_approval";
  const { error } = await supabaseAdmin.from("profiles").update(updates as never).eq("id", user.id);
  if (error) return false;
  if (role === "locator") await notifyLocatorApplication(p.full_name || user.email || "", user.email ?? "");
  return true;
}

function onboardingMetadata(meta: Record<string, unknown>, interests: InterestKey[], intent: string | null, newRole: string | null) {
  const extra: Record<string, unknown> = {};
  if (intent) extra.signup_intent = intent;
  if (newRole) extra.role = newRole;
  return {
    ...meta,
    interests,
    onboarding_completed_at: (meta.onboarding_completed_at as string | undefined) ?? new Date().toISOString(),
    ...extra,
  };
}

async function maybeChangeRole(user: User, p: ProfileRow | null, firstTime: boolean, interests: InterestKey[]): Promise<string | null> {
  const target = roleChangeFor(p, firstTime, interests);
  if (!target || !p) return null;
  return (await applyRole(user, p, target)) ? target : null;
}

async function loadProfile(userId: string): Promise<ProfileRow | null> {
  const { data } = await supabaseAdmin.from("profiles").select("role, full_name, created_at").eq("id", userId).maybeSingle();
  return (data as ProfileRow | null) ?? null;
}

export async function saveOnboarding(user: User, interests: InterestKey[], intent: string | null): Promise<OnboardingResult> {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const p = await loadProfile(user.id);
  const newRole = await maybeChangeRole(user, p, !meta.onboarding_completed_at, interests);
  await supabaseAdmin.auth.admin.updateUserById(user.id, { user_metadata: onboardingMetadata(meta, interests, intent, newRole) });
  await recordLeadInterests(user.email ?? "", interests.map((k) => INTERESTS[k].label));
  return { interests, role: newRole ?? p?.role ?? null, roleChanged: !!newRole };
}

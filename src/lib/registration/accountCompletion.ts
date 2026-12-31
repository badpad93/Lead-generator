import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { contactFromProfile, fullNameOf, type RegistrationContact } from "./contactRules";
import { COMPLETION_COLUMNS, contactSatisfied, requiresContact, type CompletionProfile } from "./completionRule";
import { captureWithRetry, hasSalesLead, profileLeadInput } from "./crmSync";

/** S4-01E: reading and saving the completion fields (rule: completionRule.ts). */

export async function loadCompletionProfile(userId: string): Promise<CompletionProfile | null> {
  const { data, error } = await supabaseAdmin.from("profiles").select(COMPLETION_COLUMNS).eq("id", userId).maybeSingle();
  if (error) throw new Error(`profile read failed: ${error.code ?? "unknown"}`);
  return (data as CompletionProfile | null) ?? null;
}

export interface ContactStatus {
  required: boolean;
  complete: boolean;
  email: string;
  contact: RegistrationContact;
}

export async function contactStatus(userId: string, authEmail: string | null): Promise<ContactStatus> {
  const profile = await loadCompletionProfile(userId);
  return {
    required: requiresContact(profile),
    complete: contactSatisfied(profile, authEmail),
    email: profile?.email || authEmail || "",
    contact: contactFromProfile(profile),
  };
}

/**
 * Save the completed contact details on the profile (creating the profile
 * for an account that has none yet, with the default self-service role),
 * then bring the CRM lead up to date. The profile write must succeed; a
 * CRM problem is logged and retried on the next save or sign-in.
 */
export async function saveAccountContact(userId: string, authEmail: string, contact: RegistrationContact): Promise<CompletionProfile> {
  const existing = await loadCompletionProfile(userId);
  const fields = {
    full_name: fullNameOf(contact),
    phone: contact.phone,
    address: contact.address,
    city: contact.city,
    state: contact.state,
    zip: contact.zip,
  };
  const write = existing
    ? supabaseAdmin.from("profiles").update({ ...fields, ...(existing.email ? {} : { email: authEmail }) }).eq("id", userId)
    : supabaseAdmin.from("profiles").upsert({ id: userId, email: authEmail, role: "operator", country: "US", ...fields }, { onConflict: "id" });
  const { error } = await write;
  if (error) throw new Error(`profile write failed: ${error.code ?? "unknown"}`);
  const saved: CompletionProfile = { ...(existing ?? { role: "operator", storefront_tenant_id: null }), ...fields, email: existing?.email || authEmail };
  await syncProfileToCrm(userId, saved);
  return saved;
}

/** Fill the CRM lead's missing contact details from a complete profile (retried on failure). Never throws. */
export async function syncProfileToCrm(userId: string, profile: CompletionProfile): Promise<void> {
  if (!profile.email || !hasSalesLead(profile)) return;
  await captureWithRetry(userId, profileLeadInput(profile, profile.email));
}

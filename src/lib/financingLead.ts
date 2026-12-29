import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeEmail } from "@/lib/signupLead";

/**
 * S4-01B: the CRM lead a financing application belongs to. Applicants now
 * apply from an account, which already has a signup lead (deduplicated by
 * email), so the application reuses that lead instead of creating a second
 * one. Falls back to the earlier business-name match. On reuse only a
 * neutral line is noted: no credit answers, date of birth or application
 * payload, and the lead's status and owner are left as they are.
 * Server only.
 */

export interface ExistingLead { id: string; account_id: string | null }

function likeLiteral(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function byEmail(email: string): Promise<ExistingLead | null> {
  if (!email) return null;
  const { data } = await supabaseAdmin
    .from("sales_leads")
    .select("id, account_id")
    .ilike("email", likeLiteral(email))
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return (data as ExistingLead | null) ?? null;
}

async function byBusinessName(name: string): Promise<ExistingLead | null> {
  if (!name) return null;
  const { data } = await supabaseAdmin
    .from("sales_leads")
    .select("id, account_id")
    .eq("business_name", name)
    .limit(1)
    .maybeSingle();
  return (data as ExistingLead | null) ?? null;
}

export function financingNote(at: Date): string {
  return `Financing pre-qualification submitted ${at.toISOString().slice(0, 10)}.`;
}

async function noteApplication(leadId: string, at: Date): Promise<void> {
  const { data } = await supabaseAdmin.from("sales_leads").select("notes").eq("id", leadId).maybeSingle();
  const line = financingNote(at);
  const notes = String(data?.notes ?? "");
  if (notes.split("\n").includes(line)) return;
  await supabaseAdmin.from("sales_leads").update({ notes: notes ? `${notes}\n${line}` : line }).eq("id", leadId);
}

/** The applicant's existing lead (email first), noted with the submission. Never throws. */
export async function financingLeadFor(email: string, businessName: string, at = new Date()): Promise<ExistingLead | null> {
  try {
    const lead = (await byEmail(normalizeEmail(email))) ?? (await byBusinessName(businessName));
    if (lead) await noteApplication(lead.id, at);
    return lead;
  } catch (e) {
    console.error("[financing] lead lookup failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

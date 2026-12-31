import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { attributionSummary, type Attribution } from "@/lib/attribution";
import { signupIntentNote } from "@/lib/experience/wizardCopy";
import type { SignupIntent } from "@/lib/experience/returnPath";
import { normalizePhone } from "@/lib/registration/contactRules";

/**
 * REG-07: every legitimate registration becomes a CRM lead and gets one
 * welcome email, entirely server-side.
 *
 * - Leads are deduplicated by normalized email (a retry, a second signup
 *   channel or an earlier intake form never creates a second lead).
 * - No business name is required: the person's name stands in.
 * - The welcome email is sent at most once per account, recorded on the
 *   auth user's app_metadata (not user-editable) before sending.
 * - Storefront customers are not sales leads and are skipped.
 */

/** Staff member new signup leads are assigned to (configurable, B2). */
const DEFAULT_ASSIGNEE_EMAIL = "james@apexaivending.com";

export interface SignupLeadInput {
  email: string;
  fullName: string;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  companyName?: string | null;
  role: string;
  /** "account_completion": an existing account completed its contact details (S4-01E). */
  channel: "email" | "google" | "microsoft" | "yahoo" | "oauth" | "account_completion";
  attribution?: Attribution | null;
  /** S4-01B: what they signed up for (already sanitized). Only the page, never its query, is noted. */
  intent?: SignupIntent | null;
  /** Sales rep credit from a ?rep= link, as typed (trimmed). */
  salesRep?: string | null;
}

export interface SignupLeadResult {
  leadId: string | null;
  created: boolean;
  skipped?: "storefront_customer" | "no_email";
  /** S4-01E: contact columns filled on an existing lead (never overwrites valid data). */
  filled?: string[];
  /** S4-01E: the CRM write failed; the caller records it for an idempotent retry. */
  failed?: boolean;
}

const orNull = (v: string | null | undefined): string | null => (v ? v : null);

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

/** Escape LIKE wildcards so an email (which often contains "_") matches literally. */
function likeLiteral(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Map an account role to the CRM entity type (null when it has no CRM meaning). */
export function entityTypeForRole(role: string): "operator" | "location" | null {
  if (role === "operator") return "operator";
  if (role === "location_manager" || role === "requestor") return "location";
  return null;
}

async function assigneeId(): Promise<string | null> {
  const email = normalizeEmail(process.env.SIGNUP_LEAD_ASSIGNEE_EMAIL) || DEFAULT_ASSIGNEE_EMAIL;
  const { data } = await supabaseAdmin.from("profiles").select("id").eq("email", email).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

async function existingLeadId(email: string): Promise<string | null> {
  const { data } = await supabaseAdmin
    .from("sales_leads")
    .select("id")
    .ilike("email", likeLiteral(email))
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

async function accountIdFor(input: SignupLeadInput, businessName: string, assignee: string | null): Promise<string | null> {
  try {
    const { findOrCreateSalesAccount } = await import("@/lib/salesAccountResolver");
    const account = await findOrCreateSalesAccount({
      business_name: businessName,
      contact_name: orNull(input.fullName),
      phone: orNull(input.phone),
      email: normalizeEmail(input.email),
      address: orNull(input.address),
      assigned_to: assignee,
      created_by: assignee,
    });
    return account.id;
  } catch (e) {
    console.error("[signup-lead] account resolve failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

interface LeadKeys { email: string; businessName: string; accountId: string | null; assignee: string | null }

/**
 * The lead's notes: how they registered, first-touch source and, since
 * S4-01B, what they signed up for and any rep credit. Registering is not an
 * application, a purchase, a request or marketing consent, and the notes
 * say only what happened.
 */
export function signupLeadNotes(input: SignupLeadInput): string {
  const intent = input.intent ? signupIntentNote(input.intent) : null;
  const rep = (input.salesRep ?? "").trim().slice(0, 100);
  return [
    input.channel === "account_completion"
      ? `Existing ${input.role} account completed its contact details. Source: ${attributionSummary(input.attribution ?? null)}`
      : `Registered via ${input.channel} as ${input.role}. Source: ${attributionSummary(input.attribution ?? null)}`,
    intent ? `Signed up for: ${intent}` : null,
    rep ? `Sales rep credit: ${rep}` : null,
  ].filter(Boolean).join("\n");
}

function leadRow(input: SignupLeadInput, { email, businessName, accountId, assignee }: LeadKeys) {
  return {
    business_name: businessName,
    contact_name: orNull(input.fullName),
    email,
    phone: orNull(input.phone),
    address: orNull(input.address),
    city: orNull(input.city),
    state: orNull(input.state),
    zip_code: orNull(input.zip),
    source: "website_signup",
    entity_type: entityTypeForRole(input.role),
    notes: signupLeadNotes(input),
    account_id: accountId,
    assigned_to: assignee,
    created_by: assignee,
  };
}

function skipReason(input: SignupLeadInput, email: string): SignupLeadResult["skipped"] {
  if (!email) return "no_email";
  return input.role === "customer" ? "storefront_customer" : undefined;
}

type LeadContactColumn = "contact_name" | "phone" | "address" | "city" | "state" | "zip_code";

const blank = (v: unknown) => typeof v !== "string" || v.trim() === "";

/** The incoming value for each contact column, when the stored one is missing (or, for phone, unusable). */
export function leadContactFill(stored: Partial<Record<LeadContactColumn, unknown>>, input: SignupLeadInput): Partial<Record<LeadContactColumn, string>> {
  const incoming: Record<LeadContactColumn, string | null | undefined> = {
    contact_name: input.fullName, phone: input.phone, address: input.address,
    city: input.city, state: input.state, zip_code: input.zip,
  };
  const fill: Partial<Record<LeadContactColumn, string>> = {};
  for (const [column, value] of Object.entries(incoming) as Array<[LeadContactColumn, string | null | undefined]>) {
    const replaceable = blank(stored[column]) || (column === "phone" && !normalizePhone(stored[column]));
    if (value && value.trim() && replaceable) fill[column] = value.trim();
  }
  return fill;
}

/**
 * S4-01E: an existing lead (an earlier form, import or registration) gets
 * the contact details it is missing. Valid stored values, ownership,
 * status, notes and commissions are left alone; no second lead is made.
 */
async function fillExistingLead(leadId: string, input: SignupLeadInput): Promise<string[] | null> {
  const { data, error } = await supabaseAdmin
    .from("sales_leads")
    .select("contact_name, phone, address, city, state, zip_code")
    .eq("id", leadId)
    .maybeSingle();
  if (error || !data) return null;
  const fill = leadContactFill(data as Partial<Record<LeadContactColumn, unknown>>, input);
  const columns = Object.keys(fill);
  if (columns.length === 0) return [];
  const { error: updateError } = await supabaseAdmin.from("sales_leads").update(fill).eq("id", leadId);
  if (updateError) {
    console.error("[signup-lead] contact fill failed:", updateError.code ?? "unknown");
    return null;
  }
  return columns;
}

/** Create (or find and complete) the CRM lead for a registration. Never throws. */
export async function captureSignupLead(input: SignupLeadInput): Promise<SignupLeadResult> {
  const email = normalizeEmail(input.email);
  const skipped = skipReason(input, email);
  if (skipped) return { leadId: null, created: false, skipped };

  const existing = await existingLeadId(email);
  if (existing) {
    const filled = await fillExistingLead(existing, input);
    return filled ? { leadId: existing, created: false, filled } : { leadId: existing, created: false, filled: [], failed: true };
  }

  const businessName = [input.companyName, input.fullName, email].map((v) => (v ?? "").trim()).find(Boolean) as string;
  const assignee = await assigneeId();
  const accountId = await accountIdFor(input, businessName, assignee);

  const { data, error } = await supabaseAdmin
    .from("sales_leads")
    .insert(leadRow(input, { email, businessName, accountId, assignee }))
    .select("id")
    .single();
  if (error || !data) {
    console.error("[signup-lead] lead insert failed:", error?.code ?? "unknown");
    return { leadId: null, created: false, failed: true };
  }
  return { leadId: data.id as string, created: true };
}

type WelcomeRole = "operator" | "locator" | "location_manager";

function welcomeRole(role: string): WelcomeRole | null {
  if (role === "operator" || role === "locator" || role === "location_manager") return role;
  if (role === "requestor") return "location_manager";
  return null;
}

interface WelcomeTarget { email: string; firstName: string; role: WelcomeRole }

/** Who to welcome, or null for storefront customers and roles with no welcome. */
async function welcomeTarget(userId: string): Promise<WelcomeTarget | null> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("email, full_name, role, storefront_tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.email || profile.storefront_tenant_id) return null;
  const role = welcomeRole(String(profile.role));
  if (!role) return null;
  const firstName = String(profile.full_name ?? "").split(" ")[0];
  return { email: String(profile.email), firstName: firstName || "there", role };
}

/** Atomically-enough claim the one welcome for this account (marker before send). */
async function claimWelcome(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  const user = data?.user;
  if (!user || user.app_metadata?.welcome_email_sent_at) return false;
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    app_metadata: { ...user.app_metadata, welcome_email_sent_at: new Date().toISOString() },
  });
  return !error;
}

/**
 * Send the welcome email once per account. Returns true when this call sent
 * it. The marker is written before sending, so retries and races do not
 * send a second email (a failed send is logged, not retried).
 */
export async function sendWelcomeOnce(userId: string): Promise<boolean> {
  const target = await welcomeTarget(userId);
  if (!target || !(await claimWelcome(userId))) return false;
  try {
    const { sendWelcomeEmail } = await import("@/lib/welcomeEmail");
    await sendWelcomeEmail({ to: target.email, firstName: target.firstName, role: target.role });
    return true;
  } catch (e) {
    console.error("[welcome] send failed:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** ONB-01: tell the team a locator applied (best-effort, at signup time). */
export async function notifyLocatorApplication(name: string, email: string): Promise<void> {
  try {
    const { sendLocatorSignupAdminNotification } = await import("@/lib/welcomeEmail");
    await sendLocatorSignupAdminNotification({ name, email });
  } catch (e) {
    console.error("[locator-alert] send failed:", e instanceof Error ? e.message : e);
  }
}

/**
 * Sprint 2: note what a new registrant says they want on their CRM lead, so
 * sales follow-up is relevant. Context only; it changes no access. Replaces
 * an earlier "Interests:" line instead of stacking them. Never throws.
 */
export async function recordLeadInterests(email: string, labels: string[]): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized || labels.length === 0) return;
  try {
    const id = await existingLeadId(normalized);
    if (!id) return;
    const { data } = await supabaseAdmin.from("sales_leads").select("notes").eq("id", id).maybeSingle();
    const kept = String(data?.notes ?? "").split("\n").filter((l) => l && !l.startsWith("Interests: "));
    await supabaseAdmin.from("sales_leads").update({ notes: [...kept, `Interests: ${labels.join("; ")}`].join("\n") }).eq("id", id);
  } catch (e) {
    console.error("[signup-lead] interests note failed:", e instanceof Error ? e.message : e);
  }
}

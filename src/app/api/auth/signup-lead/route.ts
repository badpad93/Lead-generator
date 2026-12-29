import { contactProblem } from "@/lib/signupContact";
import type { User } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { attributionFromCookieHeader } from "@/lib/attribution";
import { captureSignupLead, notifyLocatorApplication, sendWelcomeOnce } from "@/lib/signupLead";
import { readIntent } from "@/lib/experience/returnPath";
import { cleanRep } from "@/lib/experience/signupHandoff";

/**
 * POST /api/auth/signup-lead — called once by the OAuth callback (Google,
 * Microsoft, Yahoo) after a provider signup. Email/password signups do the
 * same work inside /api/auth/signup-email.
 *
 * Idempotent: the lead is deduplicated by normalized email and the welcome
 * email is sent at most once per account, so a retried or repeated call
 * never creates a second lead or email. No business name is required.
 * S4-01B: the signup intent (sanitized) and any ?rep= credit are noted on a
 * new lead; a rep credit is kept on the profile only when it has none yet.
 * S4-01C: the intent is also kept on the account (as email signups already
 * do) so guided journeys can start from it. Never overwrites a stored one.
 */
async function keepSignupIntent(user: User, intent: ReturnType<typeof readIntent>): Promise<void> {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  if (!intent.intent || meta.signup_intent) return;
  try {
    const extra = intent.next ? { signup_next: intent.next } : {};
    await supabaseAdmin.auth.admin.updateUserById(user.id, { user_metadata: { ...meta, signup_intent: intent.intent, ...extra } });
  } catch (e) {
    console.error("[signup-lead] intent not kept:", e instanceof Error ? e.message : e);
  }
}

export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { data: profile, error: readError } = await supabaseAdmin
    .from("profiles")
    .select("full_name, company_name, role, referring_sales_rep_name")
    .eq("id", user.id)
    .maybeSingle();

  if (readError || !profile) return NextResponse.json({ error: "Unable to load profile" }, { status: 503 });
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const contact = {
    phone: text(body?.phone) ?? "", address: text(body?.address) ?? "",
    city: text(body?.city) ?? "", state: text(body?.state) ?? "", zip: text(body?.zip) ?? "",
  };
  const problem = contactProblem(contact);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const salesRep = cleanRep(body.sales_rep_name);
  const keepRep = salesRep && !profile.referring_sales_rep_name ? { referring_sales_rep_name: salesRep } : {};
  const { error: saveError } = await supabaseAdmin.from("profiles")
    .update({ ...contact, ...keepRep }).eq("id", user.id).select("id").single();
  if (saveError) return NextResponse.json({ error: "Unable to save profile" }, { status: 503 });

  const role = String(profile?.role || "operator");
  const fullName = text(profile?.full_name) || text(body.contact_name) || "";
  const provider = String(user.app_metadata?.provider || "oauth");
  const channel = (["google", "microsoft", "yahoo"].includes(provider) ? provider : "oauth") as "google" | "microsoft" | "yahoo" | "oauth";

  const intent = readIntent({ intent: body.intent, next: body.next });
  await keepSignupIntent(user, intent);
  const lead = await captureSignupLead({
    email: user.email,
    fullName,
    ...contact,
    companyName: text(profile?.company_name) || text(body.business_name),
    role,
    channel,
    attribution: attributionFromCookieHeader(req.headers.get("cookie")),
    intent,
    salesRep,
  });
  if (lead.created && role === "locator") await notifyLocatorApplication(fullName || user.email, user.email);
  const welcomed = await sendWelcomeOnce(user.id);

  return NextResponse.json({ ok: true, lead_id: lead.leadId, created: lead.created, welcomed }, { status: lead.created ? 201 : 200 });
}

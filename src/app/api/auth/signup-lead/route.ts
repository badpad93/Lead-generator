import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { attributionFromCookieHeader } from "@/lib/attribution";
import { captureSignupLead, notifyLocatorApplication, sendWelcomeOnce } from "@/lib/signupLead";

/**
 * POST /api/auth/signup-lead — called once by the OAuth callback (Google,
 * Microsoft, Yahoo) after a provider signup. Email/password signups do the
 * same work inside /api/auth/signup-email.
 *
 * Idempotent: the lead is deduplicated by normalized email and the welcome
 * email is sent at most once per account, so a retried or repeated call
 * never creates a second lead or email. No business name is required.
 */
export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("full_name, phone, address, city, state, zip, company_name, role")
    .eq("id", user.id)
    .maybeSingle();

  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const role = String(profile?.role || "operator");
  const fullName = text(profile?.full_name) || text(body.contact_name) || "";
  const provider = String(user.app_metadata?.provider || "oauth");
  const channel = (["google", "microsoft", "yahoo"].includes(provider) ? provider : "oauth") as "google" | "microsoft" | "yahoo" | "oauth";

  const lead = await captureSignupLead({
    email: user.email,
    fullName,
    phone: text(profile?.phone) || text(body.phone),
    address: text(profile?.address) || text(body.address),
    city: text(profile?.city) || text(body.city),
    state: text(profile?.state) || text(body.state),
    zip: text(profile?.zip) || text(body.zip),
    companyName: text(profile?.company_name) || text(body.business_name),
    role,
    channel,
    attribution: attributionFromCookieHeader(req.headers.get("cookie")),
  });
  if (lead.created && role === "locator") await notifyLocatorApplication(fullName || user.email, user.email);
  const welcomed = await sendWelcomeOnce(user.id);

  return NextResponse.json({ ok: true, lead_id: lead.leadId, created: lead.created, welcomed }, { status: lead.created ? 201 : 200 });
}

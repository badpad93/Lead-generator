import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser } from "@/lib/salesAuth";
import { canRepSeeLead, normalizeEmail } from "@/lib/leadActivity";
import { resolveCapabilities, type ResolvedCapabilities } from "@/lib/capabilities/model";
import { loadCapabilityFacts } from "@/lib/capabilities/server";
import { crmGoalSummary, type CrmGoalSummary } from "@/lib/journeys/guide";
import { loadGuideForSubject } from "@/lib/journeys/server/guideData";

/**
 * GET /api/sales/leads/[id]/customer-goals — S4-01C "Customer Goals" for a
 * lead the rep may see (same scoping as the lead's activity panel). Uses
 * the dashboard's own calculation. Read-only: it never qualifies, assigns
 * or creates leads, writes notes or contacts anyone, and returns no
 * application answers, amounts or other confidential details.
 */
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "private, no-store" };

type Payload = { account: false } | ({ account: true } & CrmGoalSummary);

/** Escape LIKE wildcards so the email matches literally (case-insensitively). */
const likeLiteral = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

async function customerFor(email: string) {
  const { data } = await supabaseAdmin.from("profiles").select("id, email").ilike("email", likeLiteral(email)).limit(1);
  const profile = Array.isArray(data) ? (data[0] as { id: string; email: string } | undefined) : undefined;
  if (!profile) return null;
  const { data: auth } = await supabaseAdmin.auth.admin.getUserById(profile.id);
  return auth?.user ?? null;
}

/** The lead's email if the viewer may see this lead, else an error response. */
async function visibleLeadEmail(req: NextRequest, id: string): Promise<{ email: string | null } | NextResponse> {
  const viewer = await getSalesUser(req);
  if (!viewer) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { data: lead, error } = await supabaseAdmin.from("sales_leads").select("id, email, assigned_to").eq("id", id).single();
  if (error || !lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  if (!canRepSeeLead(lead.assigned_to, viewer)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return { email: normalizeEmail(lead.email) };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const lead = await visibleLeadEmail(req, (await params).id);
  if (lead instanceof NextResponse) return lead;
  const customer = lead.email ? await customerFor(lead.email) : null;
  if (!customer) return NextResponse.json({ account: false } satisfies Payload, { headers: NO_STORE });

  const { facts } = await loadCapabilityFacts(customer);
  const resolved: ResolvedCapabilities = resolveCapabilities(facts);
  const subject = { id: customer.id, email: customer.email ?? null, meta: (customer.user_metadata ?? {}) as Record<string, unknown> };
  const { guide, lastActivityAt } = await loadGuideForSubject(subject, resolved);
  return NextResponse.json({ account: true, ...crmGoalSummary(guide, lastActivityAt) } satisfies Payload, { headers: NO_STORE });
}

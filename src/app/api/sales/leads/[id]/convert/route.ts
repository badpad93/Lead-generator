import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser } from "@/lib/salesAuth";
import { assertCanAccess } from "@/lib/sales/assertCanAccess";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id: leadId } = await params;
  const denied = await assertCanAccess(user, "lead", leadId);
  if (denied) return denied;
  const body = await req.json();
  const { pipeline_id } = body;

  if (!pipeline_id) return NextResponse.json({ error: "pipeline_id required" }, { status: 400 });

  // Fetch lead
  const { data: lead, error: leadErr } = await supabaseAdmin
    .from("sales_leads")
    .select("*")
    .eq("id", leadId)
    .single();

  if (leadErr || !lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  if (lead.status === "qualified") {
    return NextResponse.json({ error: "Lead has already been converted" }, { status: 400 });
  }

  const { data: existingItem } = await supabaseAdmin
    .from("pipeline_items")
    .select("id")
    .eq("lead_id", leadId)
    .limit(1)
    .maybeSingle();

  if (existingItem) {
    return NextResponse.json({ error: "Lead is already in a pipeline" }, { status: 400 });
  }

  // Route both the find and the create through the shared resolver
  // so normalized email/name/phone matching applies uniformly.
  let accountId = lead.account_id;
  if (!accountId) {
    const { findOrCreateSalesAccount } = await import("@/lib/salesAccountResolver");
    try {
      const resolved = await findOrCreateSalesAccount({
        business_name: lead.business_name,
        contact_name: lead.contact_name,
        email: lead.email,
        phone: lead.phone,
        address: lead.address,
      });
      accountId = resolved.id;
    } catch {
      accountId = null;
    }
  }

  // Get pipeline + first step
  const { data: pipeline } = await supabaseAdmin
    .from("pipelines")
    .select("id, type")
    .eq("id", pipeline_id)
    .single();

  const { data: firstStep } = await supabaseAdmin
    .from("pipeline_steps")
    .select("id")
    .eq("pipeline_id", pipeline_id)
    .order("order_index")
    .limit(1)
    .maybeSingle();

  // For location-type leads, the account is the location itself, not an
  // operator. Don't assign it as the deal's account — operator gets picked
  // later in the order flow.
  const isLocationLead = lead.entity_type === "location";

  // Auto-create a deal for sales-type pipelines so the converted lead
  // shows up on the Deals page.
  let dealId: string | null = null;
  if (pipeline?.type === "sales") {
    const { data: deal } = await supabaseAdmin
      .from("sales_deals")
      .insert({
        business_name: lead.business_name || lead.contact_name || "Converted Lead",
        assigned_to: lead.assigned_to || user.id,
        stage: "new",
        value: 0,
        lead_id: leadId,
        account_id: isLocationLead ? null : accountId,
        pipeline_id,
        immediate_need: lead.immediate_need || null,
      })
      .select("id")
      .single();
    if (deal) dealId = deal.id;
  }

  // Look up linked location (created when a location-type lead was added)
  let locationId: string | null = null;
  const { data: linkedLocation } = await supabaseAdmin
    .from("locations")
    .select("id")
    .eq("sales_lead_id", leadId)
    .maybeSingle();
  if (linkedLocation) {
    locationId = linkedLocation.id;
  } else if (lead.entity_type === "location") {
    // Fallback: try multiple matching strategies for locations created before
    // the sales_lead_id column existed
    const strategies: [string, string][] = [
      ...(lead.email ? [["decision_maker_email", lead.email] as [string, string]] : []),
      ...(lead.business_name ? [["location_name", lead.business_name] as [string, string]] : []),
      ...(lead.address ? [["address", lead.address] as [string, string]] : []),
    ];

    for (const [col, val] of strategies) {
      const { data: found } = await supabaseAdmin
        .from("locations")
        .select("id")
        .eq(col, val)
        .limit(1)
        .maybeSingle();
      if (found) {
        locationId = found.id;
        await supabaseAdmin
          .from("locations")
          .update({ sales_lead_id: leadId })
          .eq("id", found.id);
        break;
      }
    }

    // No location record exists at all — create one from the lead data
    if (!locationId) {
      const { data: newLoc } = await supabaseAdmin
        .from("locations")
        .insert({
          location_name: lead.business_name || lead.contact_name || "Unknown Location",
          address: lead.address || null,
          phone: lead.phone || null,
          decision_maker_name: lead.contact_name || null,
          decision_maker_email: lead.email || null,
          sales_lead_id: leadId,
        })
        .select("id")
        .single();
      if (newLoc) locationId = newLoc.id;
    }
  }

  const pipelineItemAccountId = isLocationLead ? null : accountId;

  // Create pipeline item
  const { data: pipelineItem, error: piErr } = await supabaseAdmin
    .from("pipeline_items")
    .insert({
      pipeline_id,
      account_id: pipelineItemAccountId,
      lead_id: leadId,
      location_id: locationId,
      name: lead.business_name || lead.contact_name || "Converted Lead",
      status: "active",
      current_step_id: firstStep?.id || null,
      assigned_to: lead.assigned_to || user.id,
      deal_id: dealId,
    })
    .select("id")
    .single();

  if (piErr) return NextResponse.json({ error: piErr.message }, { status: 500 });

  // Link the deal back to the pipeline item
  if (dealId) {
    await supabaseAdmin.from("sales_deals").update({ pipeline_item_id: pipelineItem.id }).eq("id", dealId);
  }

  // Archive lead (mark as qualified)
  await supabaseAdmin
    .from("sales_leads")
    .update({ status: "qualified", account_id: accountId })
    .eq("id", leadId);

  return NextResponse.json({
    success: true,
    pipeline_item_id: pipelineItem.id,
    account_id: accountId,
    deal_id: dealId,
  }, { status: 201 });
}

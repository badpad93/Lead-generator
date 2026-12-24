import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser, isElevatedRole } from "@/lib/salesAuth";
import { validateStageTransition } from "@/lib/dealValidation";
import { computeLineTotal } from "@/lib/pricing/lineItems";
import { resyncOrderTotals } from "@/lib/pricing/orderSync";
import type { DealStage } from "@/lib/salesTypes";
import { assertCanAccess } from "@/lib/sales/assertCanAccess";

const DEFAULT_COMMISSION_RATE = 0.10;

const DEFAULT_FULFILLMENT_ITEMS = [
  "Confirm customer contact info",
  "Send welcome / onboarding email",
  "Schedule setup or delivery",
  "Verify payment received",
  "Complete service delivery",
  "Follow-up satisfaction check",
];

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "deal", id);
  if (denied) return denied;

  const { data, error } = await supabaseAdmin
    .from("sales_deals")
    .select("*, deal_services(*)")
    .eq("id", id)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 404 });
  return NextResponse.json(data);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "deal", id);
  if (denied) return denied;
  const body = await req.json();

  // Fetch current deal with services
  const { data: deal, error: dealErr } = await supabaseAdmin
    .from("sales_deals")
    .select("*, deal_services(*), sales_leads:lead_id(*)")
    .eq("id", id)
    .single();

  if (dealErr || !deal) {
    return NextResponse.json({ error: "Deal not found" }, { status: 404 });
  }

  // Deal locking: reject edits to won/lost deals (admin can unlock)
  if (deal.locked_at && !isElevatedRole(user.role)) {
    return NextResponse.json(
      { error: "This deal is locked. Only admins can modify won or lost deals." },
      { status: 403 }
    );
  }

  const allowed = ["stage", "value", "business_name", "account_id"];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in body) updates[key] = body[key];
  }

  // Stage validation gates
  if (body.stage && body.stage !== deal.stage) {
    const newStage = body.stage as DealStage;
    const validation = validateStageTransition(deal, newStage);

    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.errors.join(". "), validation_errors: validation.errors },
        { status: 422 }
      );
    }

    // Lock deal when moving to won or lost
    if (newStage === "won" || newStage === "lost") {
      updates.locked_at = new Date().toISOString();
    }

    // Admin claw back: unlock when moving away from won/lost
    if (
      isElevatedRole(user.role) &&
      (deal.stage === "won" || deal.stage === "lost") &&
      newStage !== "won" &&
      newStage !== "lost"
    ) {
      updates.locked_at = null;
    }
  }

  // If stage → won, auto-create account + order + commission
  if (body.stage === "won" && deal.stage !== "won") {
    const lead = deal.sales_leads;

    // Auto-attach account via dedup-guarded resolver.
    if (!deal.account_id) {
      const { findOrCreateSalesAccount } = await import("@/lib/salesAccountResolver");
      try {
        const account = await findOrCreateSalesAccount({
          business_name: deal.business_name,
          contact_name: lead?.contact_name ?? null,
          phone: lead?.phone ?? null,
          email: lead?.email ?? null,
          address: lead?.address ?? null,
        });
        updates.account_id = account.id;
      } catch {
        // Leave account_id null on failure — non-fatal.
      }
    }

    // Auto-create order from deal services
    const services = deal.deal_services || [];
    if (services.length > 0) {
      const total = services.reduce((sum: number, s: { price: number }) => sum + Number(s.price), 0);
      const recipientEmail = lead?.email || deal.sales_leads?.email || "james@apexaivending.com";

      const { data: order } = await supabaseAdmin
        .from("sales_orders")
        .insert({
          deal_id: id,
          account_id: (updates.account_id as string) || deal.account_id || null,
          created_by: user.id,
          total_value: total,
          status: "draft",
          recipient_email: recipientEmail,
          notes: `Auto-created from deal: ${deal.business_name}`,
        })
        .select("id")
        .single();

      if (order) {
        // Route every line through the canonical calculator (Phase 5C-a4)
        // so total_price is populated; deal_services.price is a per-service
        // line total (quantity 1). The old insert set only the legacy
        // `price` column, leaving total_price NULL/0 and the header drifting
        // from its lines.
        const orderItems = services.map((s: { service_name: string; price: number }) => ({
          order_id: order.id,
          service_name: s.service_name,
          item_type: "other",
          quantity: 1,
          unit_price: Number(s.price),
          discount_percent: 0,
          total_price: computeLineTotal(1, Number(s.price), 0),
          price: Number(s.price),
          notes: null,
        }));
        await supabaseAdmin.from("order_items").insert(orderItems);

        // Reconcile the header to the persisted lines.
        await resyncOrderTotals(order.id);

        // Create fulfillment checklist for the order
        const checklistItems = DEFAULT_FULFILLMENT_ITEMS.map((label, i) => ({
          order_id: order.id,
          label,
          sort_order: i,
        }));
        await supabaseAdmin.from("fulfillment_items").insert(checklistItems);
      }

      // Create commission record for the assigned rep
      const repId = deal.assigned_to;
      if (repId) {
        const commissionAmount = total * DEFAULT_COMMISSION_RATE;
        await supabaseAdmin.from("sales_commissions").insert({
          deal_id: id,
          order_id: order?.id || null,
          user_id: repId,
          commission_rate: DEFAULT_COMMISSION_RATE,
          deal_value: total,
          commission_amount: commissionAmount,
          status: "pending",
        });
      }
    }
  }

  const { data, error } = await supabaseAdmin
    .from("sales_deals")
    .update(updates)
    .eq("id", id)
    .select("*, deal_services(*)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "deal", id);
  if (denied) return denied;

  if (!isElevatedRole(user.role)) {
    return NextResponse.json({ error: "Only admins can delete deals" }, { status: 403 });
  }

  // Detach orders so the FK doesn't block deletion
  await supabaseAdmin.from("sales_orders").update({ deal_id: null }).eq("deal_id", id);

  const { error } = await supabaseAdmin.from("sales_deals").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

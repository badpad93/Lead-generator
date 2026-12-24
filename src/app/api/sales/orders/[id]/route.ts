import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser, isElevatedRole, type SalesUser } from "@/lib/salesAuth";
import { writeAuditLog } from "@/lib/paymentLedger";
import { splitOrderPatch } from "@/lib/orders/orderPatchPolicy";
import { assessOrderDeletable, deleteBlockMessage } from "@/lib/orders/deleteGuard";
import { assertCanAccess } from "@/lib/sales/assertCanAccess";
import { archiveAndDelete } from "@/lib/archiveDelete";
import { signDocumentField } from "@/lib/storage/privateDocuments";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "order", id);
  if (denied) return denied;

  // First attempt: full select with profile joins (works if FKs are wired).
  // Falls back gracefully when PostgREST can't resolve relationships.
  let data: Record<string, unknown> | null = null;
  let error: { message: string } | null = null;

  const full = await supabaseAdmin
    .from("sales_orders")
    .select("*, sales_accounts:account_id(*), order_items(*), assigned_profile:assigned_rep_id(full_name, email)")
    .eq("id", id)
    .single();

  if (full.error) {
    // Retry without the assigned_profile join — the FK between sales_orders.assigned_rep_id
    // and profiles may not be declared, which makes PostgREST reject the embed.
    const minimal = await supabaseAdmin
      .from("sales_orders")
      .select("*, sales_accounts:account_id(*), order_items(*)")
      .eq("id", id)
      .single();
    if (minimal.error) {
      error = { message: minimal.error.message };
    } else {
      data = minimal.data as Record<string, unknown>;
      // Manually fetch the assigned rep profile
      const repId = (data as { assigned_rep_id?: string }).assigned_rep_id;
      if (repId) {
        const { data: rep } = await supabaseAdmin
          .from("profiles")
          .select("full_name, email")
          .eq("id", repId)
          .single();
        if (rep) data.assigned_profile = rep;
      }
    }
  } else {
    data = full.data as Record<string, unknown>;
  }

  if (error || !data) return NextResponse.json({ error: error?.message || "Not found" }, { status: 404 });

  // Fetch activity log — also tolerate missing FK on user_id
  let activities: Array<Record<string, unknown>> = [];
  const actFull = await supabaseAdmin
    .from("order_activity_log")
    .select("*, profiles:user_id(full_name)")
    .eq("order_id", id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (actFull.error) {
    const actMin = await supabaseAdmin
      .from("order_activity_log")
      .select("*")
      .eq("order_id", id)
      .order("created_at", { ascending: false })
      .limit(50);
    activities = (actMin.data as Array<Record<string, unknown>>) || [];
  } else {
    activities = (actFull.data as Array<Record<string, unknown>>) || [];
  }

  // Fetch documents
  let documents: Array<Record<string, unknown>> = [];
  const docFull = await supabaseAdmin
    .from("order_documents")
    .select("*, profiles:uploaded_by(full_name)")
    .eq("order_id", id)
    .order("created_at", { ascending: false });
  if (docFull.error) {
    const docMin = await supabaseAdmin
      .from("order_documents")
      .select("*")
      .eq("order_id", id)
      .order("created_at", { ascending: false });
    documents = (docMin.data as Array<Record<string, unknown>>) || [];
  } else {
    documents = (docFull.data as Array<Record<string, unknown>>) || [];
  }

  // SEC-15: stored document refs → short-lived signed URLs.
  documents = await signDocumentField(documents, "file_url");

  return NextResponse.json({ ...data, activities, documents });
}

/**
 * TXN-01: money fields are not client-writable. A non-admin request that
 * carries any of them is rejected; an admin may override only with an
 * explicit override_reason, and every override writes an audit_logs row
 * (before/after) plus an order activity entry.
 */
async function auditFinancialOverride(args: {
  orderId: string;
  actorId: string;
  reason: string;
  before: Record<string, unknown> | null;
  money: Record<string, unknown>;
}) {
  const { orderId, actorId, reason, before, money } = args;
  const beforeSubset: Record<string, unknown> = {};
  for (const k of Object.keys(money)) beforeSubset[k] = before ? before[k] ?? null : null;
  await writeAuditLog({
    actorId,
    action: "sales_order_financial_override",
    entityType: "sales_order",
    entityId: orderId,
    reason,
    before: beforeSubset,
    after: money,
  });
  await supabaseAdmin.from("order_activity_log").insert({
    order_id: orderId,
    user_id: actorId,
    activity_type: "financial_override",
    description: `Admin financial override (${Object.keys(money).join(", ")}): ${reason}`,
  });
}

function rejectMoneyFields(user: SalesUser, money: Record<string, unknown>, reason: string): NextResponse | null {
  const fields = Object.keys(money);
  if (fields.length === 0) return null;
  if (user.role !== "admin") {
    return NextResponse.json(
      { error: "Payment, invoice and amount fields change only from recorded payments or an admin override", fields },
      { status: 403 },
    );
  }
  if (!reason) {
    return NextResponse.json({ error: "override_reason is required for an admin financial override", fields }, { status: 400 });
  }
  return null;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const accessDenied = await assertCanAccess(user, "order", id);
  if (accessDenied) return accessDenied;
  const body = ((await req.json().catch(() => ({}))) || {}) as Record<string, unknown>;

  const { general, money } = splitOrderPatch(body);
  const reason = typeof body.override_reason === "string" ? body.override_reason.trim() : "";
  const denied = rejectMoneyFields(user, money, reason);
  if (denied) return denied;

  const isOverride = Object.keys(money).length > 0;
  let before: Record<string, unknown> | null = null;
  if (isOverride) {
    const { data: current } = await supabaseAdmin.from("sales_orders").select("*").eq("id", id).maybeSingle();
    if (!current) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    before = current as Record<string, unknown>;
  }

  const updates: Record<string, unknown> = { ...general, ...money, updated_at: new Date().toISOString() };
  const { data, error } = await supabaseAdmin
    .from("sales_orders")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (isOverride) await auditFinancialOverride({ orderId: id, actorId: user.id, reason, before, money });

  // Log status change if order_status was updated
  if (body.order_status || body.payment_status || body.fulfillment_status) {
    const desc = body._activity_description || `Status updated`;
    await supabaseAdmin.from("order_activity_log").insert({
      order_id: id,
      user_id: user.id,
      activity_type: "status_change",
      description: desc,
    });
  }

  return NextResponse.json(data);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "order", id);
  if (denied) return denied;

  if (!isElevatedRole(user.role)) {
    return NextResponse.json({ error: "Only admins can delete orders" }, { status: 403 });
  }

  // Gather commercial-history evidence BEFORE deleting anything. Hard
  // deleting a sales_order cascades order_items + order_activity_log away
  // and orphans its purchase_agreements (order_id -> NULL). An order that
  // has been invoiced, paid, or whose agreement the customer has seen must
  // never be silently destroyed this way (this is how Order #108 was lost).
  const { data: order } = await supabaseAdmin
    .from("sales_orders")
    .select("order_status, invoice_status, payment_status, financial_spine_invoice_id")
    .eq("id", id)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const { data: agreements } = await supabaseAdmin
    .from("purchase_agreements")
    .select("agreement_status")
    .eq("order_id", id);

  const { data: invoiceRow } = await supabaseAdmin
    .from("invoices")
    .select("id")
    .eq("order_id", id)
    .limit(1)
    .maybeSingle();

  const assessment = assessOrderDeletable({
    orderStatus: order.order_status,
    invoiceStatus: order.invoice_status,
    paymentStatus: order.payment_status,
    financialSpineInvoiceId: order.financial_spine_invoice_id,
    hasCanonicalInvoiceRow: !!invoiceRow,
    agreementStatuses: (agreements ?? []).map((a) => a.agreement_status as string | null),
  });
  if (!assessment.deletable) {
    return NextResponse.json(
      { error: deleteBlockMessage(assessment.reason as string), reason: assessment.reason },
      { status: 409 },
    );
  }

  // TXN-03: archive the order with everything its delete removes (items,
  // locations, documents, ...) and delete it in one transaction.
  const result = await archiveAndDelete("sales_orders", id, user.id, "Draft order deleted from the sales CRM");
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, archive_id: result.archiveId });
}

import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser, isElevatedRole } from "@/lib/salesAuth";
import { assertCanAccess, gateSalesRecord } from "@/lib/sales/assertCanAccess";
import { signDocumentField } from "@/lib/storage/privateDocuments";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const gate = await gateSalesRecord(await getSalesUser(req), "account", id);
  if (gate.denied) return gate.denied;

  // Fetch account with related leads, deals, orders, documents, equipment.
  // Equipment fetch is wrapped so a missing account_equipment table on an
  // environment without migration 123 doesn't break the whole account page.
  const equipmentQuery = supabaseAdmin
    .from("account_equipment")
    .select("*")
    .eq("account_id", id)
    .order("assigned_at", { ascending: false })
    .then((r) => r, () => ({ data: [] as unknown[], error: null as unknown }));

  const [accountRes, leadsRes, dealsRes, ordersRes, docsRes, equipmentRes] = await Promise.all([
    supabaseAdmin.from("sales_accounts").select("*").eq("id", id).single(),
    supabaseAdmin.from("sales_leads").select("*").eq("account_id", id).order("created_at", { ascending: false }),
    supabaseAdmin.from("sales_deals").select("*, deal_services(*)").eq("account_id", id).order("created_at", { ascending: false }),
    supabaseAdmin.from("sales_orders").select("*, order_items(*)").eq("account_id", id).order("created_at", { ascending: false }),
    supabaseAdmin.from("sales_documents").select("*").eq("account_id", id).order("created_at", { ascending: false }),
    equipmentQuery,
  ]);

  if (accountRes.error) return NextResponse.json({ error: accountRes.error.message }, { status: 404 });

  return NextResponse.json({
    ...accountRes.data,
    leads: leadsRes.data || [],
    deals: dealsRes.data || [],
    orders: ordersRes.data || [],
    // SEC-15: stored document refs → short-lived signed URLs.
    documents: await signDocumentField(docsRes.data, "file_url"),
    equipment: equipmentRes.data || [],
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "account", id);
  if (denied) return denied;
  const body = await req.json();

  const allowed = ["business_name", "contact_name", "phone", "email", "address", "notes", "entity_type", "assigned_to"];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in body) updates[key] = body[key];
  }

  const { data, error } = await supabaseAdmin
    .from("sales_accounts")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "account", id);
  if (denied) return denied;

  if (!isElevatedRole(user.role)) {
    return NextResponse.json({ error: "Only admins can delete accounts" }, { status: 403 });
  }

  // Detach related records so FK constraints don't block the delete.
  // Leads, deals, and orders survive but lose their account link.
  await supabaseAdmin.from("sales_leads").update({ account_id: null }).eq("account_id", id);
  await supabaseAdmin.from("sales_deals").update({ account_id: null }).eq("account_id", id);
  await supabaseAdmin.from("sales_orders").update({ account_id: null }).eq("account_id", id);
  await supabaseAdmin.from("sales_documents").delete().eq("account_id", id);

  const { error } = await supabaseAdmin.from("sales_accounts").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser, isElevatedRole } from "@/lib/salesAuth";
import { assertCanAccessAll } from "@/lib/sales/assertCanAccess";

type DocumentBody = { account_id?: unknown; order_id?: unknown; file_url: unknown; file_name?: unknown; type?: unknown };

function documentRow(b: DocumentBody) {
  return {
    account_id: b.account_id || null,
    order_id: b.order_id || null,
    file_url: b.file_url,
    file_name: b.file_name || null,
    type: b.type || "contract",
  };
}

/** POST /api/sales/documents — register a document after uploading to storage */
export async function POST(req: NextRequest) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const { account_id, order_id, file_url, file_name, type } = body;
  if (!file_url) {
    return NextResponse.json({ error: "file_url required" }, { status: 400 });
  }
  // SEC-12: only attach to records the caller can access.
  const denied = await assertCanAccessAll(user, [["order", order_id], ["account", account_id]]);
  if (denied) return denied;

  const { data, error } = await supabaseAdmin
    .from("sales_documents")
    .insert(documentRow({ account_id, order_id, file_url, file_name, type }))
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data, { status: 201 });
}

/** DELETE /api/sales/documents?id=<id> */
export async function DELETE(req: NextRequest) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!isElevatedRole(user.role)) {
    return NextResponse.json({ error: "Only admins can delete documents" }, { status: 403 });
  }

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const { error } = await supabaseAdmin.from("sales_documents").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getSalesUser } from "@/lib/salesAuth";
import { assertCanAccess } from "@/lib/sales/assertCanAccess";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSalesUser(req);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const denied = await assertCanAccess(user, "order", id);
  if (denied) return denied;
  const body = await req.json();

  const { data, error } = await supabaseAdmin
    .from("order_activity_log")
    .insert({
      order_id: id,
      user_id: user.id,
      activity_type: body.activity_type || "note",
      description: body.description || "",
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data, { status: 201 });
}

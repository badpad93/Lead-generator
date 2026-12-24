import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUserId } from "@/lib/adminAuth";

/**
 * Phase 0A (owner decision 1): the authenticated payout workflow for
 * marketplace sales. Reveals the seller's full payout details for ONE
 * purchase, to an admin only, and records every reveal in audit_logs
 * (who, which purchase, when; never the numbers themselves).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const adminId = await getAdminUserId(req);
  if (!adminId) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { id } = await params;

  const { data: purchase } = await supabaseAdmin
    .from("user_listing_purchases")
    .select("id, seller_id")
    .eq("id", id)
    .maybeSingle();
  if (!purchase) return NextResponse.json({ error: "Purchase not found" }, { status: 404 });

  const { data: seller } = await supabaseAdmin
    .from("profiles")
    .select("full_name, company_name, payout_method, payout_email, payout_bank_name, payout_routing_number, payout_account_number, payout_notes")
    .eq("id", (purchase as { seller_id: string }).seller_id)
    .maybeSingle();

  // Record the reveal before returning anything (who, which purchase, when; never the numbers).
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    actor_id: adminId,
    action: "payout_bank_details_revealed",
    entity_type: "user_listing_purchase",
    entity_id: id,
  });
  if (auditError) return NextResponse.json({ error: "Could not record access; try again" }, { status: 503 });

  return NextResponse.json({ payout_details: seller || null }, { headers: { "Cache-Control": "no-store" } });
}

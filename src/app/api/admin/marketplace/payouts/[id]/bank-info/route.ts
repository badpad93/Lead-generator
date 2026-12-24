import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUserId } from "@/lib/adminAuth";

/**
 * Reveals the full ACH details for a payout so admin can run the transfer.
 * Explicitly admin-only. Fetched on demand (not embedded in the list) so
 * the full account/routing numbers only cross the wire when the admin
 * actually clicks the reveal button.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const adminId = await getAdminUserId(req);
  if (!adminId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;

  const { data: payout } = await supabaseAdmin
    .from("marketplace_payouts")
    .select("id, partner_id, amount")
    .eq("id", id)
    .maybeSingle();
  if (!payout) return NextResponse.json({ error: "Payout not found" }, { status: 404 });

  const { data: bank } = await supabaseAdmin
    .from("placement_bank_accounts")
    .select("method, bank_name, account_holder, account_type, routing_number, account_number, notes, verified_at")
    .eq("partner_id", payout.partner_id)
    .eq("active", true)
    .maybeSingle();

  if (!bank) return NextResponse.json({ bank_account: null });
  // Phase 0A: every reveal of full bank details is recorded (never the numbers).
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    actor_id: adminId,
    action: "payout_bank_details_revealed",
    entity_type: "marketplace_payout",
    entity_id: id,
  });
  if (auditError) return NextResponse.json({ error: "Could not record access; try again" }, { status: 503 });
  return NextResponse.json({ bank_account: bank });
}

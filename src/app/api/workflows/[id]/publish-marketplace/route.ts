import { NextRequest, NextResponse } from "next/server";
import { getAdminUserId } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { publishLocationRequest } from "@/lib/marketplace/publishLocationRequest";

/**
 * POST /api/workflows/[id]/publish-marketplace — REV-03. Admins publish a
 * location-services workflow to the placement marketplace. Idempotent: a
 * workflow that is already published returns its existing contract.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const adminId = await getAdminUserId(req);
  if (!adminId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;

  const { data: workflow } = await supabaseAdmin.from("workflows").select("id, workflow_type").eq("id", id).maybeSingle();
  if (!workflow) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
  if (workflow.workflow_type !== "location_services") {
    return NextResponse.json({ error: "Only location services requests can be published" }, { status: 400 });
  }

  const { contractId, created } = await publishLocationRequest(id);
  if (!contractId) return NextResponse.json({ error: "Could not publish this request" }, { status: 500 });
  await supabaseAdmin.from("audit_logs").insert({
    actor_id: adminId, action: "marketplace_publish_location_request", entity_type: "workflows", entity_id: id,
    after: { placement_contract_id: contractId, created },
  });
  return NextResponse.json({ ok: true, contract_id: contractId, created });
}

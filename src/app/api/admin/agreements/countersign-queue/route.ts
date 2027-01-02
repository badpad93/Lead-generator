import { NextRequest, NextResponse } from "next/server";
import { getAdminUserId } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadCountersignQueues } from "@/lib/agreements/countersignQueue";

/**
 * GET /api/admin/agreements/countersign-queue
 *
 * Admin only. How many agreements wait for the company's signature in each
 * queue, with a link to each. Counts only, no names or contact details.
 */
export async function GET(req: NextRequest) {
  const adminId = await getAdminUserId(req);
  if (!adminId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const queues = await loadCountersignQueues(supabaseAdmin);
    return NextResponse.json({ queues }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[admin/countersign-queue]", err instanceof Error ? err.message : "failed");
    return NextResponse.json({ error: "Could not load the countersign queue" }, { status: 500 });
  }
}

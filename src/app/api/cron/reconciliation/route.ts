import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { runReconciliation } from "@/lib/paymentReconciliation";
import { writeAuditLog } from "@/lib/paymentLedger";
import { withMonitoring } from "@/lib/monitoring";

/**
 * Daily Vercel Cron entry point. Wired at 22:00 UTC (5pm ET) in vercel.json.
 * Also accepts admin-token calls so we can trigger from the reconciliation UI.
 *
 * Auth:
 *   - Vercel Cron sends a "authorization: Bearer $CRON_SECRET" header. We
 *     accept that when CRON_SECRET is configured.
 *   - Otherwise falls back to admin auth (the /admin/financial/reconciliation
 *     page calls this endpoint with an admin's session token).
 */

async function isAdminAuthorized(req: NextRequest): Promise<boolean> {
  const { getAdminUserId } = await import("@/lib/adminAuth");
  const adminId = await getAdminUserId(req);
  return !!adminId;
}

async function handle(req: NextRequest): Promise<NextResponse> {
  const cronOk = isCronAuthorized(req);
  const adminOk = cronOk ? true : await isAdminAuthorized(req);
  if (!cronOk && !adminOk) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const summary = await runReconciliation();

  await writeAuditLog({
    actorId: null,
    action: cronOk ? "reconciliation_cron_ran" : "reconciliation_manual_ran",
    entityType: "system",
    metadata: summary as unknown as Record<string, unknown>,
  });

  return NextResponse.json(summary);
}

// Vercel Cron dispatches GET requests
async function monitoredGET(req: NextRequest) { return handle(req); }
// UI "Run now" button uses POST
async function monitoredPOST(req: NextRequest) { return handle(req); }

// OPS-01: report thrown errors and 5xx responses.
export const GET = withMonitoring("cron:reconciliation", monitoredGET);
export const POST = withMonitoring("cron:reconciliation", monitoredPOST);

import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { runPaymentReminders } from "@/lib/paymentReminders";
import { writeAuditLog } from "@/lib/paymentLedger";
import { withMonitoring } from "@/lib/monitoring";

/**
 * Hourly Vercel Cron entry point for invoice reminder emails.
 * Wired in vercel.json. Auth via CRON_SECRET (same as reconciliation).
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

  const summary = await runPaymentReminders();

  await writeAuditLog({
    actorId: null,
    action: cronOk ? "reminders_cron_ran" : "reminders_manual_ran",
    entityType: "system",
    metadata: summary as unknown as Record<string, unknown>,
  });

  return NextResponse.json(summary);
}

async function monitoredGET(req: NextRequest) { return handle(req); }
async function monitoredPOST(req: NextRequest) { return handle(req); }

// OPS-01: report thrown errors and 5xx responses.
export const GET = withMonitoring("cron:reminders", monitoredGET);
export const POST = withMonitoring("cron:reminders", monitoredPOST);

import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cronAuth";
import { runLocationServiceSweep } from "@/lib/locationServicesBilling";
import { withMonitoring } from "@/lib/monitoring";

/**
 * Location Services recurring billing sweep.
 *
 * Wired to Vercel Cron daily (see vercel.json); bills any subscription whose
 * weekly invoice is due. Auth via CRON_SECRET; an admin JWT is also accepted
 * so a human can force a run from the browser to debug.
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
  const summary = await runLocationServiceSweep();
  return NextResponse.json(summary);
}

async function monitoredGET(req: NextRequest) {
  return handle(req);
}

async function monitoredPOST(req: NextRequest) {
  return handle(req);
}

// OPS-01: report thrown errors and 5xx responses.
export const GET = withMonitoring("cron:location-services-sweep", monitoredGET);
export const POST = withMonitoring("cron:location-services-sweep", monitoredPOST);

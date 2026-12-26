import { NextRequest, NextResponse } from "next/server";
import { getAdminUserId } from "@/lib/adminAuth";
import { clampDays, conversionReport } from "@/lib/conversionMetrics";

/** GET /api/admin/analytics/conversions?days=30 — ANA-01 conversion report (admins only, aggregates). */
export async function GET(req: NextRequest) {
  const adminId = await getAdminUserId(req);
  if (!adminId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const days = clampDays(req.nextUrl.searchParams.get("days"));
  return NextResponse.json(await conversionReport(days));
}

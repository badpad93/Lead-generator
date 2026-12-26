import { NextRequest, NextResponse } from "next/server";
import { getAdminUserId } from "@/lib/adminAuth";
import { clampDays } from "@/lib/conversionMetrics";
import { leadGeneratorUsage } from "@/lib/leadGeneratorUsage";

/** GET /api/admin/lead-generator/usage?days=30 — REV-01 usage report (admins only, read-only). */
export async function GET(req: NextRequest) {
  const adminId = await getAdminUserId(req);
  if (!adminId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await leadGeneratorUsage(clampDays(req.nextUrl.searchParams.get("days"))));
}

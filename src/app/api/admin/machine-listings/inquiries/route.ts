import { NextRequest, NextResponse } from "next/server";
import { getAdminUserId } from "@/lib/adminAuth";
import { recentInquiries } from "@/lib/vendingTrader/server/inquiries";

export const dynamic = "force-dynamic";

/** GET /api/admin/machine-listings/inquiries: the latest buyer inquiries about machine listings (administrators only). */
export async function GET(req: NextRequest) {
  if (!(await getAdminUserId(req))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    return NextResponse.json({ inquiries: await recentInquiries() });
  } catch {
    return NextResponse.json({ error: "Could not load inquiries." }, { status: 500 });
  }
}

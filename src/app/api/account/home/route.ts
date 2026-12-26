import { NextRequest, NextResponse } from "next/server";
import { getAuthUserFromRequest } from "@/lib/apiAuth";
import { loadHomeSummary } from "@/lib/experience/homeData";

/** GET /api/account/home — the caller's personalized home summary. */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const summary = await loadHomeSummary(user);
  return NextResponse.json(summary, { headers: { "Cache-Control": "private, no-store" } });
}

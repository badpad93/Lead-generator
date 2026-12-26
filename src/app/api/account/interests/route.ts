import { NextRequest, NextResponse } from "next/server";
import { getAuthUserFromRequest } from "@/lib/apiAuth";
import { sanitizeInterests } from "@/lib/experience/interests";
import { readIntent } from "@/lib/experience/returnPath";
import { saveOnboarding } from "@/lib/experience/onboarding";

/**
 * POST /api/account/interests — save "What brings you to Vending
 * Connector?" for the caller. Body: { interests: string[], intent?, next? }.
 * Returns where to go next (the preserved destination, else home).
 */
export async function POST(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { interests?: unknown; intent?: unknown; next?: unknown };
  const interests = sanitizeInterests(body.interests);
  if (interests.length === 0) {
    return NextResponse.json({ error: "Choose at least one option" }, { status: 400 });
  }
  const intent = readIntent({ intent: body.intent, next: body.next });
  const result = await saveOnboarding(user, interests, intent.intent);
  return NextResponse.json({ ...result, next: intent.next ?? "/dashboard" });
}

import { NextRequest, NextResponse } from "next/server";
import { getAuthUserFromRequest } from "@/lib/apiAuth";
import { sanitizeInterests } from "@/lib/experience/interests";
import { readIntent } from "@/lib/experience/returnPath";
import { noteGoalsOnLead, recordOnboarding } from "@/lib/experience/onboarding";
import { goalsFromInterests } from "@/lib/journeys/goals";
import { savePreferenceAction } from "@/lib/journeys/server/preferencesStore";

/**
 * POST /api/account/interests — Sprint 2 endpoint, kept for compatibility
 * with pages cached before S4-01C. Body: { interests: string[], intent?, next? }.
 * The interests are saved as S4-01C goals (see /api/account/journey).
 * It never changes the account role (S4-01C).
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
  const goals = goalsFromInterests(interests);
  const saved = await savePreferenceAction(user.id, { type: "set_goals", goals, primary: null });
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  await recordOnboarding(user, "onboarding_completed_at", intent.intent);
  await noteGoalsOnLead(user.email, saved.prefs);
  return NextResponse.json({ interests, goals: saved.prefs.activeGoals, roleChanged: false, next: intent.next ?? "/dashboard" });
}

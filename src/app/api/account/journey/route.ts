import type { User } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { getAuthUserFromRequest } from "@/lib/apiAuth";
import { getCapabilities } from "@/lib/capabilities/server";
import { readIntent } from "@/lib/experience/returnPath";
import { noteGoalsOnLead, recordOnboarding } from "@/lib/experience/onboarding";
import { parsePreferenceAction, type JourneyPreferences, type PreferenceAction } from "@/lib/journeys/preferences";
import { loadGoalState } from "@/lib/journeys/server/guideData";
import { savePreferenceAction } from "@/lib/journeys/server/preferencesStore";
import { contactRequiredResponse } from "@/lib/registration/contactGateApi";

/**
 * S4-01C customer goals and journey preferences for the signed-in caller.
 *
 *   GET  → { goals, canSave }: current goals (explicit, else suggested).
 *   POST { type, ... } → apply one validated change to the caller's own
 *        preferences, e.g. { type: "set_goals", goals, primary }.
 *
 * Owner-scoped: the account comes from the session, never the body.
 * Personalization only: no role, approval or record is changed.
 */
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "private, no-store" };

const GOAL_CHANGES = new Set<PreferenceAction["type"]>(["set_goals", "add_goal", "remove_goal", "set_primary", "reorder"]);

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const r = await getCapabilities(user);
  return NextResponse.json(await loadGoalState(user, r), { headers: NO_STORE });
}

/** The signed-in account allowed to change preferences, or the response that stops it. */
async function allowedUser(req: NextRequest): Promise<User | NextResponse> {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return (await contactRequiredResponse(req, user.id, user.email ?? null)) ?? user;
}

export async function POST(req: NextRequest) {
  const user = await allowedUser(req);
  if (user instanceof Response) return user;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = parsePreferenceAction(body);
  if (!action) return NextResponse.json({ error: "That change isn't supported." }, { status: 400, headers: NO_STORE });

  const intent = readIntent({ intent: body?.intent, next: body?.next }).intent;
  if (action.type === "skip_personalization") await recordOnboarding(user, "onboarding_skipped_at", intent);

  const saved = await savePreferenceAction(user.id, action);
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status, headers: NO_STORE });

  if (GOAL_CHANGES.has(action.type)) await afterGoalChange(user, saved.prefs, intent);
  return NextResponse.json({ prefs: saved.prefs }, { headers: NO_STORE });
}

/** Mark onboarding answered (once) and keep the single goals line on an existing lead. */
async function afterGoalChange(user: User, prefs: JourneyPreferences, intent: string | null) {
  if (prefs.activeGoals.length) await recordOnboarding(user, "onboarding_completed_at", intent);
  await noteGoalsOnLead(user.email, prefs);
}

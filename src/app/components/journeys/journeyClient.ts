/**
 * Browser helpers for S4-01C goal and journey changes. All changes go
 * through POST /api/account/journey, which validates them on the server.
 */
import { createBrowserClient } from "@/lib/supabase";
import type { GoalKey } from "@/lib/journeys/goals";
import type { ResolvedGoals } from "@/lib/journeys/inference";
import type { ExperienceSelection } from "@/lib/journeys/experience";

export async function authHeader(): Promise<Record<string, string>> {
  const { data } = await createBrowserClient().auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

export async function postJourney(body: Record<string, unknown>): Promise<void> {
  const res = await fetch("/api/account/journey", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "Could not save. Please try again.");
  }
}

export interface GoalState {
  goals: ResolvedGoals;
  canSave: boolean;
  /** S4-01D self-reported facts (absent from older responses). */
  experience?: ExperienceSelection;
}

export async function fetchGoalState(): Promise<GoalState> {
  const res = await fetch("/api/account/journey", { headers: await authHeader(), cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as GoalState;
}

export function saveGoals(goals: GoalKey[], primary: GoalKey | null, extra: Record<string, unknown> = {}) {
  return postJourney({ type: "set_goals", goals, primary, ...extra });
}

/** S4-01D: save self-reported facts ("I already own equipment", ...). */
export function saveExperience(facts: ExperienceSelection) {
  return postJourney({ type: "set_experience", facts });
}

/**
 * Server side of goal onboarding (S4-01C). Goals are saved in the
 * customer_journey_preferences table (see src/lib/journeys/server). This
 * module records the onboarding milestone on the auth user (so the
 * optional welcome step is not offered again) and keeps one goals line on
 * an existing CRM lead.
 *
 * Choosing goals personalizes guidance only. It never changes the account
 * role, never starts a locator or supplier application and never notifies
 * the team. (Sprint 2 moved a brand-new account's role on the first
 * answer; S4-01C removed that: the explicit routes remain the signup
 * account type, the profile account-type setting and the existing
 * application forms.) Server only.
 */
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { recordLeadInterests } from "@/lib/signupLead";
import { GOALS } from "@/lib/journeys/goals";
import { orderedGoals } from "@/lib/journeys/inference";
import type { JourneyPreferences } from "@/lib/journeys/preferences";

export type OnboardingMark = "onboarding_completed_at" | "onboarding_skipped_at";

/** Note the milestone (once) and the original signup intent (if none was kept). */
export async function recordOnboarding(user: User, mark: OnboardingMark, intent: string | null): Promise<void> {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const keepIntent = !!intent && !meta.signup_intent;
  if (meta[mark] && !keepIntent) return;
  const next: Record<string, unknown> = { ...meta, [mark]: meta[mark] ?? new Date().toISOString() };
  if (keepIntent) next.signup_intent = intent;
  await supabaseAdmin.auth.admin.updateUserById(user.id, { user_metadata: next });
}

/** Replace the single goals line on the customer's existing lead (never creates a lead). */
export async function noteGoalsOnLead(email: string | null | undefined, prefs: JourneyPreferences): Promise<void> {
  const goals = orderedGoals(prefs.activeGoals, prefs.primaryGoal);
  const labels = goals.map((g) => (g === prefs.primaryGoal ? `${GOALS[g].name} (primary)` : GOALS[g].name));
  await recordLeadInterests(email ?? "", labels);
}

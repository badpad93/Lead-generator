/**
 * Builds a customer's guide (goals, journey progress, next action and
 * resumable work) from preferences, signals and evidence. The dashboard
 * and the CRM both use this, so they always agree. Pure module.
 */
import type { AccountKind, Capability } from "@/lib/capabilities/model";
import { GOALS, type GoalKey } from "./goals";
import { inferGoals, orderedGoals, resolveGoals, type ResolvedGoals } from "./inference";
import { nextAction, resumableItems, type NextAction, type ResumeItem } from "./recommend";
import { journeyProgress } from "./progress";
import { experienceFrom, inferredForExperience, type ExperienceSelection } from "./experience";
import { exploreGoals, relatedServices, type RelatedItem } from "./related";
import { EMPTY_PREFERENCES, type JourneyPreferences } from "./preferences";
import { opportunityAction, type OpportunityGroup } from "./opportunities";
import type { CustomerEvidence, JourneyProgress, MilestoneKey, StepContext } from "./types";

export interface GuideInput {
  /** Stored preferences, or null when none are saved yet. */
  prefs: JourneyPreferences | null;
  /** Sprint 2 interests (user_metadata.interests) for customers who answered before S4-01C. */
  legacyInterests: unknown;
  signupIntent: string | null;
  signupNext: string | null;
  evidence: CustomerEvidence;
  kind: AccountKind;
  capabilities: ReadonlySet<Capability>;
  /** Relevant opportunity groups, already chosen from live inventory. */
  opportunities?: OpportunityGroup[];
}

export interface CustomerGuide {
  goals: ResolvedGoals;
  /** Active journeys, primary first. */
  journeys: JourneyProgress[];
  next: NextAction;
  resumables: ResumeItem[];
  /** S4-01D: resumable work not already shown as the next step. */
  continueItems: ResumeItem[];
  /** S4-01D: what the customer told us about where they are today. */
  experience: ExperienceSelection;
  /** S4-01D: a few existing services that pair with the customer's goals. */
  related: RelatedItem[];
  /** S4-01D: other goals worth exploring (not active, removed or already settled). */
  explore: GoalKey[];
  acknowledged: MilestoneKey[];
  checklistDismissed: boolean;
  personalizationSkipped: boolean;
  partial: boolean;
}

/** The customer's goals: explicit choices first, otherwise suggestions from signals. */
export function goalsFor(input: Omit<GuideInput, "opportunities">): ResolvedGoals {
  const inferred = inferGoals({ signupIntent: input.signupIntent, signupNext: input.signupNext, evidence: input.evidence, kind: input.kind, capabilities: input.capabilities });
  const facts = experienceFrom(input.prefs?.acknowledged ?? {});
  return resolveGoals(input.prefs, input.legacyInterests, inferredForExperience(inferred, facts));
}

export function buildGuide(input: GuideInput): CustomerGuide {
  const prefs = input.prefs ?? EMPTY_PREFERENCES;
  const goals = goalsFor(input);
  const ctx: StepContext = { evidence: input.evidence, capabilities: input.capabilities, kind: input.kind, goals: goals.active };
  const journeys = orderedGoals(goals.active, goals.primary).map((g) => journeyProgress(g, ctx, prefs));
  const resumables = resumableItems(input.evidence);
  const next = nextAction({ journeys, resumables, opportunity: opportunityAction(input.opportunities ?? []), hasGoals: goals.active.length > 0 });
  const experience = experienceFrom(prefs.acknowledged);
  const ordered = orderedGoals(goals.active, goals.primary);
  const relatedInput = { goals: ordered, retired: goals.retired, facts: experience, evidence: input.evidence };
  return {
    goals,
    journeys,
    next,
    resumables,
    continueItems: resumables.filter((r) => r.href !== next.href || r.title !== next.title),
    experience,
    related: relatedServices(relatedInput),
    explore: exploreGoals({ ...relatedInput, suggestions: goals.suggestions }),
    acknowledged: Object.keys(prefs.acknowledged) as MilestoneKey[],
    checklistDismissed: !!prefs.checklistDismissedAt,
    personalizationSkipped: !!prefs.personalizationSkippedAt,
    partial: input.evidence.unavailable.length > 0,
  };
}

// ── CRM view (S4-01C brief §15) ────────────────────────────────────────────

export interface CrmJourneySummary {
  goal: GoalKey;
  name: string;
  primary: boolean;
  completed: number;
  applicable: number;
  percent: number;
  status: JourneyProgress["status"];
  /** Completed milestone titles (records or customer-marked; no answers or amounts). */
  milestones: string[];
  nextStep: string | null;
}

export interface CrmGoalSummary {
  source: ResolvedGoals["source"];
  primary: string | null;
  interests: string[];
  journeys: CrmJourneySummary[];
  lastActivityAt: string | null;
  partial: boolean;
}

/** The same calculations as the dashboard, reduced to what a sales rep needs. */
export function crmGoalSummary(guide: CustomerGuide, lastActivityAt: string | null): CrmGoalSummary {
  const primary = guide.goals.primary;
  return {
    source: guide.goals.source,
    primary: primary ? GOALS[primary].name : null,
    interests: guide.goals.active.filter((g) => g !== primary).map((g) => GOALS[g].name),
    journeys: guide.journeys.map((j) => ({
      goal: j.goal,
      name: j.name,
      primary: j.goal === primary,
      completed: j.completed,
      applicable: j.applicable,
      percent: j.percent,
      status: j.status,
      milestones: j.steps.filter((s) => s.state === "completed" && s.applicable).map((s) => (s.completedBy === "you" ? `${s.title} (marked by customer)` : s.title)),
      nextStep: j.next?.title ?? null,
    })),
    lastActivityAt,
    partial: guide.partial,
  };
}

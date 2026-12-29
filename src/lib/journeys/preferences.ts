/**
 * A customer's goal preferences and the only ways they may change.
 * applyPreferenceAction is pure: the API validates the request, applies it
 * here, then saves with an optimistic version check. Nothing here touches
 * roles, approvals or records: removing a goal hides guidance only.
 */
import { isGoal, sanitizeGoals, type GoalKey } from "./goals";
import { stepFor } from "./catalog";
import { isMilestone, type MilestoneKey } from "./types";
import { parseExperience, withExperience, type ExperienceSelection } from "./experience";

export interface JourneyPreferences {
  /** Active goals; array order is the customer's priority order. */
  activeGoals: GoalKey[];
  primaryGoal: GoalKey | null;
  /** Goals the customer removed, kept so they can be reactivated. */
  retiredGoals: GoalKey[];
  /** Informational milestones the customer marked done → ISO time. */
  acknowledged: Partial<Record<MilestoneKey, string>>;
  /** Optional steps skipped, "goal:step" → ISO time. */
  skipped: Record<string, string>;
  checklistDismissedAt: string | null;
  personalizationSkippedAt: string | null;
  goalsUpdatedAt: string | null;
  version: number;
}

export const EMPTY_PREFERENCES: JourneyPreferences = {
  activeGoals: [], primaryGoal: null, retiredGoals: [], acknowledged: {}, skipped: {},
  checklistDismissedAt: null, personalizationSkippedAt: null, goalsUpdatedAt: null, version: 0,
};

export type PreferenceAction =
  | { type: "set_goals"; goals: GoalKey[]; primary: GoalKey | null }
  | { type: "add_goal"; goal: GoalKey }
  | { type: "remove_goal"; goal: GoalKey }
  | { type: "set_primary"; goal: GoalKey | null }
  | { type: "reorder"; goals: GoalKey[] }
  | { type: "acknowledge"; milestone: MilestoneKey }
  | { type: "unacknowledge"; milestone: MilestoneKey }
  | { type: "skip_step"; goal: GoalKey; step: string }
  | { type: "unskip_step"; goal: GoalKey; step: string }
  | { type: "dismiss_checklist" }
  | { type: "restore_checklist" }
  | { type: "skip_personalization" }
  | { type: "set_experience"; facts: Partial<ExperienceSelection> };

export type ActionResult = { ok: true; prefs: JourneyPreferences } | { ok: false; error: string };

const skipKey = (goal: GoalKey, step: string) => `${goal}:${step}`;

/** One goal is the primary automatically; a removed primary is cleared. */
function settlePrimary(goals: GoalKey[], primary: GoalKey | null): GoalKey | null {
  if (goals.length === 1) return goals[0];
  return primary && goals.includes(primary) ? primary : null;
}

function withGoals(p: JourneyPreferences, goals: GoalKey[], primary: GoalKey | null, now: string): JourneyPreferences {
  const removed = p.activeGoals.filter((g) => !goals.includes(g));
  const retiredGoals = sanitizeGoals([...p.retiredGoals.filter((g) => !goals.includes(g)), ...removed]);
  return { ...p, activeGoals: goals, primaryGoal: settlePrimary(goals, primary), retiredGoals, goalsUpdatedAt: now };
}

function sameSet(a: GoalKey[], b: GoalKey[]): boolean {
  return a.length === b.length && a.every((g) => b.includes(g));
}

type Handler<T extends PreferenceAction["type"]> = (p: JourneyPreferences, a: Extract<PreferenceAction, { type: T }>, now: string) => ActionResult;
const ok = (prefs: JourneyPreferences): ActionResult => ({ ok: true, prefs });
const fail = (error: string): ActionResult => ({ ok: false, error });

function skipStep(p: JourneyPreferences, a: { goal: GoalKey; step: string }, now: string, skip: boolean): ActionResult {
  if (!stepFor(a.goal, a.step)?.optional) return fail("Only optional steps can be skipped.");
  const skipped = { ...p.skipped };
  if (skip) skipped[skipKey(a.goal, a.step)] = now;
  else delete skipped[skipKey(a.goal, a.step)];
  return ok({ ...p, skipped });
}

function acknowledge(p: JourneyPreferences, milestone: MilestoneKey, now: string, on: boolean): ActionResult {
  const acknowledged = { ...p.acknowledged };
  if (on) acknowledged[milestone] = acknowledged[milestone] ?? now;
  else delete acknowledged[milestone];
  return ok({ ...p, acknowledged });
}

const HANDLERS: { [T in PreferenceAction["type"]]: Handler<T> } = {
  set_goals: (p, a, now) => ok({ ...withGoals(p, a.goals, a.primary, now), personalizationSkippedAt: null }),
  add_goal: (p, a, now) => ok(withGoals(p, sanitizeGoals([...p.activeGoals, a.goal]), p.primaryGoal, now)),
  remove_goal: (p, a, now) => ok(withGoals(p, p.activeGoals.filter((g) => g !== a.goal), p.primaryGoal, now)),
  set_primary: (p, a, now) =>
    a.goal && !p.activeGoals.includes(a.goal) ? fail("Choose one of your active goals.") : ok({ ...p, primaryGoal: settlePrimary(p.activeGoals, a.goal), goalsUpdatedAt: now }),
  reorder: (p, a, now) => (sameSet(a.goals, p.activeGoals) ? ok({ ...p, activeGoals: a.goals, goalsUpdatedAt: now }) : fail("Reorder must include exactly your active goals.")),
  acknowledge: (p, a, now) => acknowledge(p, a.milestone, now, true),
  unacknowledge: (p, a, now) => acknowledge(p, a.milestone, now, false),
  skip_step: (p, a, now) => skipStep(p, a, now, true),
  unskip_step: (p, a, now) => skipStep(p, a, now, false),
  dismiss_checklist: (p, _a, now) => ok({ ...p, checklistDismissedAt: now }),
  restore_checklist: (p) => ok({ ...p, checklistDismissedAt: null }),
  skip_personalization: (p, _a, now) => ok({ ...p, personalizationSkippedAt: p.personalizationSkippedAt ?? now }),
  set_experience: (p, a, now) => ok({ ...p, acknowledged: withExperience(p.acknowledged, a.facts, now) }),
};

export function applyPreferenceAction(prefs: JourneyPreferences, action: PreferenceAction, now: string): ActionResult {
  const handler = HANDLERS[action.type] as Handler<typeof action.type>;
  return handler(prefs, action as never, now);
}

// ── Request parsing (untrusted input) ──────────────────────────────────────

type Raw = Record<string, unknown>;
function goalOrNull(v: unknown): GoalKey | null | undefined {
  if (v === null) return null;
  return isGoal(v) ? v : undefined;
}

function parseGoalList(r: Raw): GoalKey[] | null {
  if (!Array.isArray(r.goals)) return null;
  const goals = sanitizeGoals(r.goals);
  return goals.length === r.goals.length ? goals : null;
}

function parseSetGoals(r: Raw): PreferenceAction | null {
  const goals = parseGoalList(r);
  const primary = r.primary === undefined ? null : goalOrNull(r.primary);
  if (!goals || primary === undefined || (primary && !goals.includes(primary))) return null;
  return { type: "set_goals", goals, primary };
}

const PARSERS: Record<PreferenceAction["type"], (r: Raw) => PreferenceAction | null> = {
  set_goals: parseSetGoals,
  add_goal: (r) => (isGoal(r.goal) ? { type: "add_goal", goal: r.goal } : null),
  remove_goal: (r) => (isGoal(r.goal) ? { type: "remove_goal", goal: r.goal } : null),
  set_primary: (r) => {
    const goal = goalOrNull(r.goal);
    return goal === undefined ? null : { type: "set_primary", goal };
  },
  reorder: (r) => {
    const goals = parseGoalList(r);
    return goals ? { type: "reorder", goals } : null;
  },
  acknowledge: (r) => (isMilestone(r.milestone) ? { type: "acknowledge", milestone: r.milestone } : null),
  unacknowledge: (r) => (isMilestone(r.milestone) ? { type: "unacknowledge", milestone: r.milestone } : null),
  skip_step: (r) => (isGoal(r.goal) && typeof r.step === "string" ? { type: "skip_step", goal: r.goal, step: r.step } : null),
  unskip_step: (r) => (isGoal(r.goal) && typeof r.step === "string" ? { type: "unskip_step", goal: r.goal, step: r.step } : null),
  dismiss_checklist: () => ({ type: "dismiss_checklist" }),
  restore_checklist: () => ({ type: "restore_checklist" }),
  skip_personalization: () => ({ type: "skip_personalization" }),
  set_experience: (r) => {
    const facts = parseExperience(r.facts);
    return facts ? { type: "set_experience", facts } : null;
  },
};

/** A well-formed action, or null. Unknown goals, milestones or types are rejected. */
export function parsePreferenceAction(raw: unknown): PreferenceAction | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Raw;
  const known = typeof r.type === "string" && Object.hasOwn(PARSERS, r.type);
  const parse = known ? PARSERS[r.type as PreferenceAction["type"]] : undefined;
  return parse ? parse(r) : null;
}

// ── Stored row ⇄ preferences ───────────────────────────────────────────────

function timestamps<K extends string>(raw: unknown, allowed: (k: string) => k is K): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) if (allowed(k) && typeof v === "string") out[k] = v;
  return out;
}

const isSkipKey = (k: string): k is string => {
  const [goal, step] = k.split(":");
  return isGoal(goal) && !!step && !!stepFor(goal, step)?.optional;
};

const strOrNull = (v: unknown) => (typeof v === "string" ? v : null);

/** Tolerant read of a customer_journey_preferences row. */
export function preferencesFromRow(row: Record<string, unknown> | null): JourneyPreferences | null {
  if (!row) return null;
  const activeGoals = sanitizeGoals(row.active_goals);
  const primary = isGoal(row.primary_goal) ? row.primary_goal : null;
  return {
    activeGoals,
    primaryGoal: settlePrimary(activeGoals, primary),
    retiredGoals: sanitizeGoals(row.retired_goals).filter((g) => !activeGoals.includes(g)),
    acknowledged: timestamps(row.acknowledged, isMilestone),
    skipped: timestamps(row.skipped, isSkipKey) as Record<string, string>,
    checklistDismissedAt: strOrNull(row.checklist_dismissed_at),
    personalizationSkippedAt: strOrNull(row.personalization_skipped_at),
    goalsUpdatedAt: strOrNull(row.goals_updated_at),
    version: Number.isInteger(row.version) ? (row.version as number) : 0,
  };
}

export function preferencesToRow(p: JourneyPreferences) {
  return {
    active_goals: p.activeGoals,
    primary_goal: p.primaryGoal,
    retired_goals: p.retiredGoals,
    acknowledged: p.acknowledged,
    skipped: p.skipped,
    checklist_dismissed_at: p.checklistDismissedAt,
    personalization_skipped_at: p.personalizationSkippedAt,
    goals_updated_at: p.goalsUpdatedAt,
  };
}

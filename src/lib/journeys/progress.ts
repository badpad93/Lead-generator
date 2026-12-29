/**
 * Deterministic journey progress (S4-01C brief §10). Pure: the same
 * definition, evidence and preferences always give the same result.
 *
 * Percent = completed applicable steps ÷ applicable steps × 100, where
 * skipped optional steps and steps that do not apply to this customer are
 * left out of both counts. Progress describes activity only. It never
 * implies eligibility, approval or a guaranteed outcome.
 */
import { GOALS, type GoalKey } from "./goals";
import { JOURNEYS } from "./catalog";
import { NOT_NEEDED_LABEL } from "./experience";
import type { JourneyPreferences } from "./preferences";
import type {
  CompletedBy, EvidenceResult, JourneyProgress, JourneyStatus, StepContext, StepDefinition, StepState, StepView,
} from "./types";

type Prefs = Pick<JourneyPreferences, "acknowledged" | "skipped">;

interface Judgement {
  state: StepState;
  label?: string;
  href?: string;
  cta?: string;
  applicable: boolean;
  completedBy: CompletedBy;
  partial?: boolean;
  notNeeded?: boolean;
}

const DEFAULT_LABEL: Record<StepState, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  awaiting_review: "Awaiting review",
  action_required: "Action required",
  optional: "Optional",
  skipped: "Skipped",
  unavailable: "Not available yet",
};

const PENDING: StepState[] = ["action_required", "awaiting_review", "in_progress"];

function acknowledgedBy(step: StepDefinition, prefs: Prefs): boolean {
  const keys = [step.milestone, ...(step.alsoCompletedBy ?? [])];
  return keys.some((k) => !!k && !!prefs.acknowledged[k]);
}

function isSkipped(goal: GoalKey, step: StepDefinition, prefs: Prefs): boolean {
  return !!step.optional && !!prefs.skipped[`${goal}:${step.id}`];
}

/** S4-01D: the first self-reported fact that makes this step unnecessary. */
function notNeeded(step: StepDefinition, prefs: Prefs): Judgement | null {
  const fact = step.notNeededWhen?.find((f) => !!prefs.acknowledged[f]);
  return fact ? { state: "skipped", label: NOT_NEEDED_LABEL[fact], applicable: false, completedBy: null, notNeeded: true } : null;
}

function fromRecords(r: EvidenceResult): Judgement {
  return { state: r.state, label: r.label, href: r.href, cta: r.cta, applicable: r.applicable !== false, completedBy: r.state === "completed" ? "records" : null };
}

const failedSource = (step: StepDefinition, ctx: StepContext) => !!step.sources?.some((s) => ctx.evidence.unavailable.includes(s));
const SOURCE_FAILED: Judgement = { state: "unavailable", label: "Status unavailable right now", applicable: true, completedBy: null, partial: true };
const SKIPPED: Judgement = { state: "skipped", applicable: false, completedBy: null };
const LOCKED: Judgement = { state: "unavailable", label: "Unlocks after approval", applicable: true, completedBy: null };
const MARKED: Judgement = { state: "completed", label: "Marked done by you", applicable: true, completedBy: "you" };

/** Records that end the question: the step is done, or it does not apply. */
const finishedByRecords = (r: EvidenceResult | null): r is EvidenceResult => !!r && (r.applicable === false || r.state === "completed");
const pendingInRecords = (r: EvidenceResult | null): r is EvidenceResult => !!r && PENDING.includes(r.state);

interface Subject {
  goal: GoalKey;
  step: StepDefinition;
}

type JudgeRule = (subject: Subject, ctx: StepContext, prefs: Prefs, r: EvidenceResult | null) => Judgement | null;

/**
 * Precedence: a failed source is never judged; a step that needs a
 * capability the account lacks stays locked; records showing completion
 * or non-applicability win; a skip hides an optional step; pending records
 * come next; then customer milestones and any other record state.
 */
const JUDGE_RULES: JudgeRule[] = [
  ({ step }, ctx) => (step.requires && !ctx.capabilities.has(step.requires) ? LOCKED : null),
  (_s, _c, _p, r) => (finishedByRecords(r) ? fromRecords(r) : null),
  ({ goal, step }, _c, prefs) => (isSkipped(goal, step, prefs) ? SKIPPED : null),
  (_s, _c, _p, r) => (pendingInRecords(r) ? fromRecords(r) : null),
  ({ step }, _c, prefs) => notNeeded(step, prefs),
  ({ step }, _c, prefs) => (acknowledgedBy(step, prefs) ? MARKED : null),
  (_s, _c, _p, r) => (r ? fromRecords(r) : null),
];

function judge(subject: Subject, ctx: StepContext, prefs: Prefs): Judgement {
  if (failedSource(subject.step, ctx)) return SOURCE_FAILED;
  const r = subject.step.evaluate ? subject.step.evaluate(ctx) : null;
  for (const rule of JUDGE_RULES) {
    const j = rule(subject, ctx, prefs, r);
    if (j) return j;
  }
  return { state: subject.step.optional ? "optional" : "not_started", applicable: true, completedBy: null };
}

function permissions(step: StepDefinition, j: Judgement) {
  const open = j.state !== "completed" && j.state !== "unavailable" && !j.notNeeded;
  return {
    canAcknowledge: !!step.milestone && (open || j.completedBy === "you"),
    canSkip: !!step.optional && j.state !== "completed" && j.applicable,
  };
}

function toView(step: StepDefinition, j: Judgement): StepView {
  return {
    id: step.id,
    title: step.title,
    description: step.description,
    href: j.href ?? step.href,
    cta: j.cta ?? step.cta,
    state: j.state,
    label: j.label ?? DEFAULT_LABEL[j.state],
    optional: step.optional === true,
    applicable: j.applicable,
    completedBy: j.completedBy,
    milestone: step.milestone ?? null,
    notNeeded: j.notNeeded === true,
    ...permissions(step, j),
  };
}

/** Customer-actionable step to do next: action needed first, then required steps in order, then optional ones. */
export function nextStep(steps: StepView[]): StepView | null {
  const actionable = (s: StepView) => s.state === "not_started" || s.state === "in_progress" || s.state === "optional";
  return (
    steps.find((s) => s.state === "action_required") ??
    steps.find((s) => !s.optional && actionable(s)) ??
    steps.find((s) => s.optional && actionable(s)) ??
    null
  );
}

function statusOf(steps: StepView[], completed: number, applicable: number, next: StepView | null): JourneyStatus {
  if (applicable === 0) return "no_steps";
  if (steps.some((s) => s.state === "action_required")) return "action_required";
  if (completed >= applicable) return "completed";
  if (!next && steps.some((s) => s.state === "awaiting_review")) return "awaiting_review";
  return completed === 0 ? "not_started" : "in_progress";
}

export function percentOf(completed: number, applicable: number): number {
  if (applicable <= 0) return 0;
  return Math.min(100, Math.round((completed / applicable) * 100));
}

export function journeyProgress(goal: GoalKey, ctx: StepContext, prefs: Prefs): JourneyProgress {
  const def = JOURNEYS[goal];
  const judged = def.steps.map((step) => ({ step, j: judge({ goal, step }, ctx, prefs) }));
  const steps = judged.map(({ step, j }) => toView(step, j));
  const counted = steps.filter((s) => s.applicable);
  const completed = counted.filter((s) => s.state === "completed").length;
  const next = nextStep(steps);
  return {
    goal,
    name: GOALS[goal].name,
    objective: def.objective,
    steps,
    completed,
    applicable: counted.length,
    percent: percentOf(completed, counted.length),
    status: statusOf(steps, completed, counted.length, next),
    next,
    partial: judged.some(({ j }) => !!j.partial),
  };
}

"use client";

import Link from "next/link";
import { AlertCircle, CheckCircle2, Circle, Clock, Lock, MinusCircle, PlayCircle } from "lucide-react";
import type { StepState, StepView } from "@/lib/journeys/types";
import type { GoalKey } from "@/lib/journeys/goals";

/**
 * One checklist step. S4-01D: open steps show what to do with one outline
 * link (the dashboard's single solid button is the Next Step card); quiet
 * text buttons for the few changes a customer may make; finished, skipped
 * and not-needed steps collapse to one line so the list stays scannable.
 * Status chips appear only when they say something ("Not started" doesn't).
 */

const ICON: Record<StepState, { Icon: typeof Circle; className: string; text: string }> = {
  completed: { Icon: CheckCircle2, className: "text-green-dark", text: "Completed" },
  in_progress: { Icon: PlayCircle, className: "text-navy", text: "In progress" },
  awaiting_review: { Icon: Clock, className: "text-amber-600", text: "Awaiting review" },
  action_required: { Icon: AlertCircle, className: "text-red-600", text: "Needs your attention" },
  not_started: { Icon: Circle, className: "text-gray-300", text: "Not started" },
  optional: { Icon: Circle, className: "text-gray-300", text: "Optional" },
  skipped: { Icon: MinusCircle, className: "text-gray-400", text: "Skipped" },
  unavailable: { Icon: Lock, className: "text-gray-400", text: "Not available yet" },
};

/** States whose label is worth showing as a chip. */
const CHIP: Partial<Record<StepState, string>> = {
  awaiting_review: "bg-amber-50 text-amber-800",
  action_required: "bg-red-50 text-red-700",
  in_progress: "bg-navy-50 text-navy",
  unavailable: "bg-gray-100 text-gray-600",
};

export interface StepActions {
  busy: boolean;
  act: (body: Record<string, unknown>) => void;
}

const QUIET = "rounded-md px-1.5 py-1 text-xs font-semibold text-gray-500 underline-offset-2 hover:text-navy hover:underline disabled:opacity-50";

function AckButton({ step, actions }: { step: StepView; actions: StepActions }) {
  if (!step.canAcknowledge || !step.milestone) return null;
  const done = step.completedBy === "you";
  return (
    <button type="button" className={QUIET} disabled={actions.busy} onClick={() => actions.act({ type: done ? "unacknowledge" : "acknowledge", milestone: step.milestone })}>
      {done ? "Undo" : "Mark as done"}
    </button>
  );
}

function SkipButton({ goal, step, actions }: { goal: GoalKey; step: StepView; actions: StepActions }) {
  const skipped = step.state === "skipped" && !step.notNeeded;
  if (!step.canSkip && !skipped) return null;
  return (
    <button type="button" className={QUIET} disabled={actions.busy} onClick={() => actions.act({ type: skipped ? "unskip_step" : "skip_step", goal, step: step.id })}>
      {skipped ? "Restore step" : "Skip"}
    </button>
  );
}

function StepButtons({ goal, step, actions }: { goal: GoalKey; step: StepView; actions: StepActions }) {
  return (
    <>
      <AckButton step={step} actions={actions} />
      <SkipButton goal={goal} step={step} actions={actions} />
      {step.notNeeded && (
        <Link href="#experience" className={QUIET}>
          Change
        </Link>
      )}
    </>
  );
}

function StepIcon({ state }: { state: StepState }) {
  const { Icon, className, text } = ICON[state];
  return (
    <span className="mt-0.5 shrink-0">
      <Icon className={`h-5 w-5 ${className}`} aria-hidden="true" />
      <span className="sr-only">{text}: </span>
    </span>
  );
}

/** Completed, skipped and not-needed steps: one line, label beside the title. */
function SettledRow({ goal, step, actions }: { goal: GoalKey; step: StepView; actions: StepActions }) {
  return (
    <li className="flex items-start gap-3 rounded-xl px-3 py-2" data-step={step.id} data-state={step.state} data-not-needed={step.notNeeded || undefined}>
      <StepIcon state={step.state} />
      <p className="min-w-0 flex-1 text-sm text-gray-500">
        <span className="font-medium text-gray-600">{step.title}</span>
        <span className="text-xs"> · {step.label}</span>
      </p>
      <span className="flex shrink-0 flex-wrap justify-end gap-1">
        <StepButtons goal={goal} step={step} actions={actions} />
      </span>
    </li>
  );
}

function OpenRow({ goal, step, isNext, actions }: { goal: GoalKey; step: StepView; isNext: boolean; actions: StepActions }) {
  const chip = CHIP[step.state];
  const canGo = step.state !== "unavailable";
  return (
    <li className={`flex gap-3 rounded-xl px-3 py-3 ${isNext ? "bg-green-50/60 ring-1 ring-green-200" : ""}`} data-step={step.id} data-state={step.state} data-up-next={isNext || undefined}>
      <StepIcon state={step.state} />
      <div className="min-w-0 flex-1 gap-4 sm:flex sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-navy">
            {step.title}
            {step.optional && <span className="text-xs font-medium text-gray-500">Optional</span>}
            {isNext && <span className="rounded-full bg-green-primary/15 px-2 py-0.5 text-xs font-semibold text-green-dark">Up next</span>}
          </p>
          {/* S4-01D: on phones only the next step keeps its description, to cut scrolling. */}
          <p className={`mt-0.5 text-sm text-gray-600 ${isNext ? "" : "hidden sm:block"}`}>{step.description}</p>
          {chip && <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${chip}`}>{step.label}</span>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 sm:mt-0 sm:shrink-0 sm:justify-end">
          {canGo && (
            <Link href={step.href} className="inline-flex min-h-8 items-center rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-green-dark ring-1 ring-green-200 hover:bg-green-50">
              {step.cta}
            </Link>
          )}
          <StepButtons goal={goal} step={step} actions={actions} />
        </div>
      </div>
    </li>
  );
}

export function StepRow({ goal, step, isNext, actions }: { goal: GoalKey; step: StepView; isNext: boolean; actions: StepActions }) {
  if (step.state === "completed" || step.state === "skipped") return <SettledRow goal={goal} step={step} actions={actions} />;
  return <OpenRow goal={goal} step={step} isNext={isNext} actions={actions} />;
}

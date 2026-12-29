"use client";

import Link from "next/link";
import { AlertCircle, CheckCircle2, Circle, Clock, Lock, MinusCircle, PlayCircle } from "lucide-react";
import type { StepState, StepView } from "@/lib/journeys/types";
import type { GoalKey } from "@/lib/journeys/goals";

/** One checklist step: status, label, link and the few changes a customer may make. */

const ICON: Record<StepState, { Icon: typeof Circle; className: string }> = {
  completed: { Icon: CheckCircle2, className: "text-green-dark" },
  in_progress: { Icon: PlayCircle, className: "text-navy" },
  awaiting_review: { Icon: Clock, className: "text-amber-600" },
  action_required: { Icon: AlertCircle, className: "text-red-600" },
  not_started: { Icon: Circle, className: "text-gray-300" },
  optional: { Icon: Circle, className: "text-gray-300" },
  skipped: { Icon: MinusCircle, className: "text-gray-400" },
  unavailable: { Icon: Lock, className: "text-gray-400" },
};

const CHIP: Partial<Record<StepState, string>> = {
  completed: "bg-green-50 text-green-dark",
  awaiting_review: "bg-amber-50 text-amber-800",
  action_required: "bg-red-50 text-red-700",
  in_progress: "bg-navy-50 text-navy",
};

export interface StepActions {
  busy: boolean;
  act: (body: Record<string, unknown>) => void;
}

function StepButtons({ goal, step, actions }: { goal: GoalKey; step: StepView; actions: StepActions }) {
  const done = step.completedBy === "you";
  const skipped = step.state === "skipped";
  const btn = "rounded-lg px-2.5 py-1 text-xs font-semibold text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-50";
  return (
    <span className="flex flex-wrap gap-2">
      {step.canAcknowledge && step.milestone && (
        <button type="button" className={btn} disabled={actions.busy} onClick={() => actions.act({ type: done ? "unacknowledge" : "acknowledge", milestone: step.milestone })}>
          {done ? "Undo" : "Mark as done"}
        </button>
      )}
      {(step.canSkip || skipped) && (
        <button type="button" className={btn} disabled={actions.busy} onClick={() => actions.act({ type: skipped ? "unskip_step" : "skip_step", goal, step: step.id })}>
          {skipped ? "Restore step" : "Skip"}
        </button>
      )}
    </span>
  );
}

function StepLink({ step, highlight }: { step: StepView; highlight: boolean }) {
  if (step.state === "completed" || step.state === "skipped" || step.state === "unavailable") return null;
  return (
    <Link href={step.href} className={`inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold ${highlight ? "bg-green-primary text-navy hover:bg-green-hover" : "text-green-dark ring-1 ring-green-200 hover:bg-green-50"}`}>
      {step.cta}
    </Link>
  );
}

export function StepRow({ goal, step, isNext, actions }: { goal: GoalKey; step: StepView; isNext: boolean; actions: StepActions }) {
  const { Icon, className } = ICON[step.state];
  const muted = step.state === "completed" || step.state === "skipped";
  return (
    <li className={`flex gap-3 rounded-xl px-3 py-3 ${isNext ? "bg-green-50 ring-1 ring-green-200" : ""}`} data-step={step.id} data-state={step.state}>
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${className}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${muted ? "text-gray-500" : "text-navy"}`}>
          {step.title}
          {step.optional && <span className="ml-2 text-xs font-medium text-gray-500">Optional</span>}
        </p>
        <p className="mt-0.5 text-sm text-gray-600">{step.description}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${CHIP[step.state] ?? "bg-gray-100 text-gray-600"}`}>{step.label}</span>
          <StepLink step={step} highlight={isNext} />
          <StepButtons goal={goal} step={step} actions={actions} />
        </div>
      </div>
    </li>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Sparkles } from "lucide-react";
import { GOAL_ICONS } from "@/app/components/journeys/GoalPicker";
import { GOALS } from "@/lib/journeys/goals";
import type { CustomerGuide } from "@/lib/journeys/guide";
import type { JourneyProgress } from "@/lib/journeys/types";
import { StepRow, type StepActions } from "./StepRow";

/**
 * C. My goals and progress. The primary journey is expanded; the others
 * are collapsed. Progress is "X of Y applicable steps": skipped optional
 * steps are left out, and it never implies approval or eligibility.
 */

const STATUS_TEXT: Record<JourneyProgress["status"], string> = {
  not_started: "Not started",
  in_progress: "In progress",
  awaiting_review: "Waiting on a review",
  action_required: "Needs your attention",
  completed: "Completed",
  no_steps: "Nothing to do yet",
};

function ProgressBar({ j }: { j: JourneyProgress }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={j.percent} aria-label={`${j.name} progress`}>
      <div className="h-full rounded-full bg-green-primary transition-all" style={{ width: `${j.percent}%` }} />
    </div>
  );
}

function Checklist({ j, actions }: { j: JourneyProgress; actions: StepActions }) {
  if (j.status === "completed") {
    return (
      <p className="rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-dark" data-testid="journey-complete">
        You&apos;ve completed your getting-started checklist.
      </p>
    );
  }
  return (
    <ol className="space-y-1" data-testid="journey-steps">
      {j.steps.map((s) => (
        <StepRow key={s.id} goal={j.goal} step={s} isNext={j.next?.id === s.id} actions={actions} />
      ))}
    </ol>
  );
}

function JourneyCard({ j, primary, open, onToggle, actions }: { j: JourneyProgress; primary: boolean; open: boolean; onToggle: () => void; actions: StepActions }) {
  const Icon = GOAL_ICONS[GOALS[j.goal].icon];
  const panel = `journey-${j.goal}`;
  return (
    <article className="rounded-2xl border border-gray-100 bg-white shadow-sm" data-testid="journey" data-goal={j.goal} data-status={j.status} data-primary={primary}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} className="flex w-full items-start gap-3 p-5 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy" aria-hidden="true">
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-navy">{j.name}</span>
            {primary && <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-dark">Primary goal</span>}
          </span>
          <span className="mt-1 block text-sm text-gray-600" data-testid="journey-count">
            {j.completed} of {j.applicable} steps complete · {STATUS_TEXT[j.status]}
          </span>
          {!open && j.next && <span className="mt-1 block truncate text-sm text-gray-700">Next: {j.next.title}</span>}
          <span className="mt-3 block">
            <ProgressBar j={j} />
          </span>
        </span>
        <ChevronDown className={`mt-1 h-5 w-5 shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={panel} className="border-t border-gray-100 px-3 pb-4 pt-2 sm:px-5">
          <p className="px-3 pb-2 text-sm text-gray-600">{j.objective}</p>
          {j.partial && <p className="px-3 pb-2 text-xs text-amber-700">Some statuses couldn&apos;t be loaded right now. They&apos;ll update when you refresh.</p>}
          <Checklist j={j} actions={actions} />
        </div>
      )}
    </article>
  );
}

function EmptyGoals() {
  return (
    <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-6 text-center" data-testid="goals-empty">
      <Sparkles className="mx-auto h-6 w-6 text-green-dark" aria-hidden="true" />
      <p className="mt-2 font-semibold text-navy">Let&apos;s personalize your experience.</p>
      <p className="mt-1 text-sm text-gray-600">Tell us what you&apos;d like to accomplish and we&apos;ll show you where to start.</p>
      <Link href="/dashboard/goals" className="mt-4 inline-flex rounded-xl bg-green-primary px-5 py-2.5 text-sm font-semibold text-navy hover:bg-green-hover">
        Choose My Goals
      </Link>
    </div>
  );
}

function Heading({ guide, actions }: { guide: CustomerGuide; actions: StepActions }) {
  const dismissed = guide.checklistDismissed;
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-lg font-bold text-navy">My goals and progress</h2>
        {guide.goals.source === "suggested" && <p className="text-sm text-gray-600" data-testid="goals-suggested">Suggested from how you joined and what you&apos;ve done here. Confirm or change them any time.</p>}
      </div>
      <div className="flex items-center gap-3 text-sm font-semibold">
        <Link href="/dashboard/goals" className="text-green-dark hover:underline">
          {guide.goals.source === "suggested" ? "Confirm my goals" : "Manage goals"}
        </Link>
        <button type="button" className="text-gray-500 hover:text-navy disabled:opacity-50" disabled={actions.busy} onClick={() => actions.act({ type: dismissed ? "restore_checklist" : "dismiss_checklist" })}>
          {dismissed ? "Show checklist" : "Hide checklist"}
        </button>
      </div>
    </div>
  );
}

export function GoalsProgress({ guide, actions }: { guide: CustomerGuide; actions: StepActions }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (guide.journeys.length === 0) {
    return (
      <section aria-label="My goals and progress" data-testid="my-goals">
        <EmptyGoals />
      </section>
    );
  }
  const isOpen = (goal: string, index: number) => open[goal] ?? index === 0;
  return (
    <section aria-label="My goals and progress" data-testid="my-goals" data-dismissed={guide.checklistDismissed}>
      <Heading guide={guide} actions={actions} />
      {!guide.checklistDismissed && (
        <div className="space-y-3">
          {guide.journeys.map((j, i) => (
            <JourneyCard key={j.goal} j={j} primary={i === 0 && !!guide.goals.primary} open={isOpen(j.goal, i)} onToggle={() => setOpen({ ...open, [j.goal]: !isOpen(j.goal, i) })} actions={actions} />
          ))}
        </div>
      )}
    </section>
  );
}

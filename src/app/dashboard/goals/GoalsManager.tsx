"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, Loader2 } from "lucide-react";
import { GoalCards, PrimaryGoal, toggleGoal } from "@/app/components/journeys/GoalPicker";
import { fetchGoalState, saveExperience, saveGoals, type GoalState } from "@/app/components/journeys/journeyClient";
import ExperienceFacts from "@/app/components/journeys/ExperienceFacts";
import { asksAboutExperience, experienceFrom, sameExperience, type ExperienceSelection } from "@/lib/journeys/experience";
import { GOALS, isGoal, type GoalKey } from "@/lib/journeys/goals";

/**
 * S4-01C goal management: add, remove, choose a primary goal and set the
 * order. Removing a goal only hides its guidance; applications, orders,
 * listings and other records are never touched, and progress returns if
 * the goal is added back.
 */

type Choice = { selected: GoalKey[]; primary: GoalKey | null };

function useGoalState(): GoalState | null | "error" {
  const [state, setState] = useState<GoalState | null | "error">(null);
  useEffect(() => {
    fetchGoalState().then(setState).catch(() => setState("error"));
  }, []);
  return state;
}

/** Saved goals (or suggestions), plus a goal requested with ?add=. */
function initialChoice(state: GoalState | null, add: string | null): Choice {
  const goals = state ? state.goals : null;
  const selected = goals ? [...goals.active] : [];
  if (isGoal(add) && !selected.includes(add)) selected.push(add);
  const primary = goals ? goals.primary : null;
  return { selected, primary: primary && selected.includes(primary) ? primary : null };
}

function move(list: GoalKey[], from: number, by: number): GoalKey[] {
  const to = from + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

function Priorities({ choice, onChange }: { choice: Choice; onChange: (c: Choice) => void }) {
  if (choice.selected.length < 2) return null;
  const btn = "rounded-lg p-1.5 text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-40";
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4" aria-labelledby="order-title" data-testid="goal-order">
      <h2 id="order-title" className="text-sm font-semibold text-navy">Order on your dashboard</h2>
      <ol className="mt-2 space-y-1">
        {choice.selected.map((g, i) => (
          <li key={g} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm text-gray-800" data-goal={g}>
            <span>
              {i + 1}. {GOALS[g].name}
            </span>
            <span className="flex gap-1">
              <button type="button" className={btn} disabled={i === 0} onClick={() => onChange({ ...choice, selected: move(choice.selected, i, -1) })} aria-label={`Move ${GOALS[g].name} up`}>
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" className={btn} disabled={i === choice.selected.length - 1} onClick={() => onChange({ ...choice, selected: move(choice.selected, i, 1) })} aria-label={`Move ${GOALS[g].name} down`}>
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-gray-500">Your primary goal always appears first.</p>
    </section>
  );
}

function retiredNotes(state: GoalState | null): Partial<Record<GoalKey, string>> {
  const notes: Partial<Record<GoalKey, string>> = {};
  for (const g of state?.goals.retired ?? []) notes[g] = "Removed earlier. Add it back and your progress is still here.";
  for (const g of state?.goals.suggestions ?? []) notes[g] = "Suggested from your activity.";
  return notes;
}

const NO_FACTS = experienceFrom({});

/** S4-01D: "Where are you today?" answers, saved after the goals and changeable here. */
function useFacts(state: GoalState | null) {
  const saved = state?.experience ?? NO_FACTS;
  const [facts, setFacts] = useState<ExperienceSelection | null>(null);
  const current = facts ?? saved;
  const persist = (goals: GoalKey[]) => (asksAboutExperience(goals) && !sameExperience(current, saved) ? saveExperience(current) : Promise.resolve());
  return { facts: current, setFacts, persist };
}

function FactsSection({ goals, facts, disabled }: { goals: GoalKey[]; facts: ReturnType<typeof useFacts>; disabled: boolean }) {
  if (!asksAboutExperience(goals)) return null;
  return (
    <div id="experience" className="scroll-mt-24">
      <ExperienceFacts value={facts.facts} onChange={facts.setFacts} disabled={disabled} />
    </div>
  );
}

function useManager() {
  const params = useSearchParams();
  const router = useRouter();
  const raw = useGoalState();
  const state = raw && raw !== "error" ? raw : null;
  const [choice, setChoice] = useState<Choice | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = choice ?? initialChoice(state, params.get("add"));
  const facts = useFacts(state);
  const save = () => {
    setSaving(true);
    setError(null);
    saveGoals(current.selected, current.primary)
      .then(() => facts.persist(current.selected))
      .then(() => router.push("/dashboard"))
      .catch((e: Error) => {
        setError(e.message);
        setSaving(false);
      });
  };
  return { raw, state, current, setChoice, facts, saving, error, save };
}

export default function GoalsManager() {
  const m = useManager();
  const blocked = m.state?.canSave === false;
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12" data-testid="goals-manager">
      <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm font-semibold text-gray-600 hover:text-navy">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to my dashboard
      </Link>
      <h1 className="mt-4 text-2xl font-bold text-navy sm:text-3xl">My goals</h1>
      <p className="mt-2 text-gray-700">Choose what you&apos;d like to accomplish. We use your goals to personalize your dashboard and suggest a next step.</p>
      <p className="mt-1 text-sm text-gray-500">Removing a goal only hides its guidance. Your applications, orders and listings stay exactly as they are.</p>
      {m.raw === null ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-green-primary" aria-label="Loading" />
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          <GoalCards selected={m.current.selected} onToggle={(g) => m.setChoice(toggleGoal(m.current.selected, m.current.primary, g))} notes={retiredNotes(m.state)} />
          <PrimaryGoal selected={m.current.selected} primary={m.current.primary} onChange={(g) => m.setChoice({ ...m.current, primary: g })} />
          <Priorities choice={m.current} onChange={m.setChoice} />
          <FactsSection goals={m.current.selected} facts={m.facts} disabled={m.saving} />
        </div>
      )}
      {blocked && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Saving goals is temporarily unavailable. Please try again later.</p>}
      {m.error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {m.error}
        </p>
      )}
      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Link href="/dashboard" className="rounded-xl px-4 py-3 text-center text-sm font-semibold text-gray-600 hover:text-navy">
          Cancel
        </Link>
        <button type="button" onClick={m.save} disabled={m.saving || blocked || m.raw === null} className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3 font-semibold text-navy hover:bg-green-hover disabled:opacity-60">
          {m.saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Save my goals
        </button>
      </div>
    </div>
  );
}

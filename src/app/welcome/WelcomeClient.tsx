"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { GoalCards, PrimaryGoal, toggleGoal } from "@/app/components/journeys/GoalPicker";
import { authHeader, fetchGoalState, postJourney, saveExperience, saveGoals, type GoalState } from "@/app/components/journeys/journeyClient";
import ExperienceFacts from "@/app/components/journeys/ExperienceFacts";
import { asksAboutExperience, experienceFrom, sameExperience, type ExperienceSelection } from "@/lib/journeys/experience";
import { goalFromIntent } from "@/lib/journeys/inference";
import type { GoalKey } from "@/lib/journeys/goals";
import { readIntent, type SignupIntent } from "@/lib/experience/returnPath";

/**
 * S4-01C "What brings you to Vending Connector?" Optional, never a
 * registration step: "Skip for Now" always continues to where the customer
 * was going. Choosing goals personalizes the dashboard only; it never
 * unlocks anything (access is decided on the server from verified records).
 */

const NO_FACTS = experienceFrom({});

interface Loaded {
  name: string;
  signup: SignupIntent | undefined;
  state: GoalState | null;
}

function useWelcomeData(): Loaded | null | "error" {
  const [data, setData] = useState<Loaded | null | "error">(null);
  useEffect(() => {
    const experience = authHeader()
      .then((headers) => fetch("/api/account/experience", { headers }))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
    Promise.all([experience, fetchGoalState().catch(() => null)])
      .then(([exp, state]) => setData({ name: String(exp?.name ?? ""), signup: exp?.signup, state }))
      .catch(() => setData("error"));
  }, []);
  return data;
}

/** URL first (the link they followed), then what was saved at signup. */
function mergeIntent(fromUrl: SignupIntent, stored: SignupIntent | undefined): SignupIntent {
  return { intent: fromUrl.intent ?? stored?.intent ?? null, next: fromUrl.next ?? stored?.next ?? null };
}

/** Saved goals, else the goal implied by how they arrived. */
function initialGoals(data: Loaded | null, intent: SignupIntent): { selected: GoalKey[]; primary: GoalKey | null } {
  const saved = data?.state?.goals;
  if (saved?.source === "explicit") return { selected: saved.active, primary: saved.primary };
  const fromIntent = goalFromIntent(intent.intent, intent.next);
  return fromIntent ? { selected: [fromIntent], primary: null } : { selected: [], primary: null };
}

function Header({ name }: { name: string }) {
  const firstName = name.split(" ")[0];
  return (
    <header>
      <p className="text-sm font-semibold uppercase tracking-wider text-green-dark">{firstName ? `Welcome, ${firstName}` : "Welcome"}</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">What brings you to Vending Connector?</h1>
      <p className="mt-2 text-gray-700">Tell us what you&apos;d like to accomplish, and we&apos;ll personalize your experience to help you get there.</p>
      <p className="mt-1 text-sm text-gray-500" id="goal-instructions">Select all that apply. You can update your goals at any time.</p>
    </header>
  );
}

function Actions({ onSkip, onSave, saving, disabled }: { onSkip: () => void; onSave: () => void; saving: boolean; disabled: boolean }) {
  return (
    <div className="mt-8 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
      <button type="button" onClick={onSkip} disabled={saving} className="rounded-xl px-4 py-3 text-center text-sm font-semibold text-gray-600 hover:text-navy disabled:opacity-60">
        Skip for Now
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={disabled}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy transition-colors hover:bg-green-hover disabled:opacity-60"
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Personalize My Dashboard
      </button>
    </div>
  );
}

function useChoice(data: Loaded | null, intent: SignupIntent) {
  const [choice, setChoice] = useState<{ selected: GoalKey[]; primary: GoalKey | null } | null>(null);
  const current = choice ?? initialGoals(data, intent);
  return {
    ...current,
    toggle: (g: GoalKey) => setChoice(toggleGoal(current.selected, current.primary, g)),
    setPrimary: (g: GoalKey | null) => setChoice({ ...current, primary: g }),
  };
}

/** S4-01D: optional "Where are you today?" answers, saved after the goals. */
function useFacts(data: Loaded | null) {
  const saved = data?.state?.experience ?? NO_FACTS;
  const [facts, setFacts] = useState<ExperienceSelection | null>(null);
  const current = facts ?? saved;
  const persist = (goals: GoalKey[]) => (asksAboutExperience(goals) && !sameExperience(current, saved) ? saveExperience(current) : Promise.resolve());
  return { facts: current, setFacts, persist };
}

/** Loading, the current choice, and the two ways out (save or skip). */
function useWelcomeFlow() {
  const params = useSearchParams();
  const raw = useWelcomeData();
  const data = raw && raw !== "error" ? raw : null;
  const intent = mergeIntent(readIntent({ intent: params.get("intent"), next: params.get("next") }), data?.signup);
  const choice = useChoice(data, intent);
  const facts = useFacts(data);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const destination = intent.next ?? "/dashboard";
  const where = { intent: intent.intent, next: intent.next };

  const save = () => {
    if (choice.selected.length === 0) return setError("Choose at least one goal, or skip for now.");
    setSaving(true);
    setError(null);
    saveGoals(choice.selected, choice.primary, where)
      .then(() => facts.persist(choice.selected))
      .then(() => window.location.assign(destination))
      .catch((e: Error) => {
        setError(e.message);
        setSaving(false);
      });
  };
  // Skipping is remembered when possible, and never blocks the customer.
  const skip = () => {
    setSaving(true);
    postJourney({ type: "skip_personalization", ...where })
      .catch(() => undefined)
      .finally(() => window.location.assign(destination));
  };
  return { name: data?.name ?? "", pending: raw === null, choice, facts, saving, error, save, skip };
}

export default function WelcomeClient() {
  const flow = useWelcomeFlow();
  const { choice } = flow;
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14" data-testid="goal-selection">
      <Header name={flow.name} />
      {flow.pending ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-green-primary" aria-label="Loading" />
        </div>
      ) : (
        <div className="mt-8 space-y-5" aria-describedby="goal-instructions">
          <GoalCards selected={choice.selected} onToggle={choice.toggle} />
          <PrimaryGoal selected={choice.selected} primary={choice.primary} onChange={choice.setPrimary} />
          {asksAboutExperience(choice.selected) && <ExperienceFacts value={flow.facts.facts} onChange={flow.facts.setFacts} disabled={flow.saving} />}
        </div>
      )}
      {flow.error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {flow.error}
        </p>
      )}
      <Actions onSkip={flow.skip} onSave={flow.save} saving={flow.saving} disabled={flow.saving || flow.pending} />
    </div>
  );
}

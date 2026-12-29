"use client";

import { Building2, Check, Coffee, Compass, DollarSign, Factory, MapPin, Package, Rocket, Tag, TrendingUp, type LucideIcon } from "lucide-react";
import { GOAL_KEYS, GOALS, type GoalIcon, type GoalKey } from "@/lib/journeys/goals";

/**
 * S4-01C goal cards, shared by /welcome and /dashboard/goals. Each card is
 * a toggle button (aria-pressed), reachable and operable by keyboard. When
 * two or more goals are chosen, an optional radio group picks the primary.
 * Choosing goals personalizes guidance only; it grants nothing.
 */

export const GOAL_ICONS: Record<GoalIcon, LucideIcon> = {
  rocket: Rocket, trending: TrendingUp, building: Building2, package: Package, dollar: DollarSign,
  tag: Tag, "map-pin": MapPin, factory: Factory, coffee: Coffee, compass: Compass,
};

function GoalCard({ goal, selected, onToggle, note }: { goal: GoalKey; selected: boolean; onToggle: () => void; note?: string }) {
  const g = GOALS[goal];
  const Icon = GOAL_ICONS[g.icon];
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={selected}
        data-goal={goal}
        className={`group flex h-full w-full items-start gap-3 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary ${
          selected ? "border-green-primary bg-green-50 ring-1 ring-green-primary" : "border-gray-200 bg-white hover:border-navy-100 hover:bg-navy-50"
        }`}
      >
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${selected ? "bg-green-primary text-navy" : "bg-navy-50 text-navy"}`} aria-hidden="true">
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-navy">{g.name}</span>
          <span className="mt-0.5 block text-sm font-medium text-gray-800">{g.statement}</span>
          <span className="mt-1 block text-sm text-gray-600">{g.description}</span>
          {note && <span className="mt-1 block text-xs font-medium text-gray-500">{note}</span>}
        </span>
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${selected ? "border-green-dark bg-green-dark text-white" : "border-gray-300 bg-white"}`}
          aria-hidden="true"
        >
          {selected && <Check className="h-3.5 w-3.5" />}
        </span>
      </button>
    </li>
  );
}

export function GoalCards({ selected, onToggle, notes = {} }: { selected: GoalKey[]; onToggle: (g: GoalKey) => void; notes?: Partial<Record<GoalKey, string>> }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2" aria-label="Goals">
      {GOAL_KEYS.map((g) => (
        <GoalCard key={g} goal={g} selected={selected.includes(g)} onToggle={() => onToggle(g)} note={notes[g]} />
      ))}
    </ul>
  );
}

/** Optional primary goal. With one goal chosen it is the primary automatically. */
export function PrimaryGoal({ selected, primary, onChange }: { selected: GoalKey[]; primary: GoalKey | null; onChange: (g: GoalKey | null) => void }) {
  if (selected.length === 0) return null;
  if (selected.length === 1) {
    return (
      <p className="text-sm text-gray-600" data-testid="primary-goal-auto">
        <strong className="text-navy">{GOALS[selected[0]].name}</strong> will be your primary goal.
      </p>
    );
  }
  return (
    <fieldset className="rounded-2xl border border-gray-200 bg-white p-4" data-testid="primary-goal">
      <legend className="px-1 text-sm font-semibold text-navy">Which matters most right now? (optional)</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {selected.map((g) => (
          <label key={g} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-gray-800 hover:bg-navy-50">
            <input type="radio" name="primary-goal" value={g} checked={primary === g} onChange={() => onChange(g)} className="h-4 w-4 accent-green-dark" />
            {GOALS[g].name}
          </label>
        ))}
        <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-gray-600 hover:bg-navy-50">
          <input type="radio" name="primary-goal" value="" checked={primary === null} onChange={() => onChange(null)} className="h-4 w-4 accent-green-dark" />
          No preference
        </label>
      </div>
    </fieldset>
  );
}

/** Toggle a goal; keep the primary only while it is still chosen. */
export function toggleGoal(selected: GoalKey[], primary: GoalKey | null, g: GoalKey): { selected: GoalKey[]; primary: GoalKey | null } {
  const next = selected.includes(g) ? selected.filter((x) => x !== g) : [...selected, g];
  return { selected: next, primary: primary && next.includes(primary) ? primary : null };
}

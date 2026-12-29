"use client";

import { useState } from "react";
import Link from "next/link";
import { UserCheck } from "lucide-react";
import ExperienceFacts from "@/app/components/journeys/ExperienceFacts";
import type { CustomerGuide } from "@/lib/journeys/guide";
import { asksAboutExperience, EXPERIENCE_COPY, selectedFacts, suggestsGrowInstead, type ExperienceSelection } from "@/lib/journeys/experience";
import type { StepActions } from "./StepRow";

/**
 * S4-01D: "Where you are today" on the guided home. Experienced customers
 * say what they already have, and introductory steps drop out of their
 * checklist. Self-reported only: nothing here creates records or changes
 * access, and it can be changed at any time.
 */

function Summary({ facts }: { facts: ExperienceSelection }) {
  const chosen = selectedFacts(facts);
  if (chosen.length === 0) {
    return <p className="text-sm text-gray-600">Already in the vending business? Tell us what you have and we&apos;ll skip what you don&apos;t need.</p>;
  }
  return (
    <ul className="flex flex-wrap gap-2" aria-label="What you told us">
      {chosen.map((f) => (
        <li key={f} className="rounded-full bg-navy-50 px-3 py-1 text-xs font-medium text-navy" data-fact={f}>
          {EXPERIENCE_COPY[f].label.replace(/\.$/, "")}
        </li>
      ))}
    </ul>
  );
}

function GrowHint() {
  return (
    <p className="mt-3 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-dark" data-testid="grow-hint">
      You told us you already operate, so <strong>Grow an Existing Vending Business</strong> may fit you better.{" "}
      <Link href="/dashboard/goals?add=grow_business" className="font-semibold underline underline-offset-2">
        Add this goal
      </Link>
    </p>
  );
}

function Notes({ guide, answered }: { guide: CustomerGuide; answered: boolean }) {
  return (
    <>
      {suggestsGrowInstead(guide.goals.active, guide.experience) && <GrowHint />}
      {answered && <p className="mt-3 text-xs text-gray-500">Self-reported. It only tailors your guidance and hasn&apos;t been verified by Vending Connector.</p>}
    </>
  );
}

function Editor({ initial, actions, onDone }: { initial: ExperienceSelection; actions: StepActions; onDone: () => void }) {
  const [draft, setDraft] = useState(initial);
  return (
    <div className="mt-3 space-y-3">
      <ExperienceFacts value={draft} onChange={setDraft} disabled={actions.busy} legend="What you already have" hint="Choose any that apply." />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onDone} className="rounded-xl px-4 py-2 text-sm font-semibold text-gray-600 hover:text-navy">
          Cancel
        </button>
        <button
          type="button"
          disabled={actions.busy}
          onClick={() => {
            actions.act({ type: "set_experience", facts: draft });
            onDone();
          }}
          className="rounded-xl border border-navy-100 bg-white px-4 py-2 text-sm font-semibold text-navy hover:bg-navy-50 disabled:opacity-60"
        >
          Save
        </button>
      </div>
    </div>
  );
}

export function ExperienceCard({ guide, actions }: { guide: CustomerGuide; actions: StepActions }) {
  const [editing, setEditing] = useState(false);
  if (!asksAboutExperience(guide.goals.active)) return null;
  const facts = guide.experience;
  const answered = selectedFacts(facts).length > 0;
  return (
    <section id="experience" className="scroll-mt-24 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="experience-title" data-testid="experience-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="experience-title" className="flex items-center gap-2 text-lg font-bold text-navy">
            <UserCheck className="h-5 w-5" aria-hidden="true" /> Where you are today
          </h2>
          <div className="mt-2">
            <Summary facts={facts} />
          </div>
        </div>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} aria-expanded={false} className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-green-dark hover:underline">
            {answered ? "Change" : "Tell us"}
          </button>
        )}
      </div>
      {editing ? <Editor initial={facts} actions={actions} onDone={() => setEditing(false)} /> : <Notes guide={guide} answered={answered} />}
    </section>
  );
}

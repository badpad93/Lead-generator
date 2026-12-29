"use client";

import { useState } from "react";
import { postJourney } from "@/app/components/journeys/journeyClient";
import type { GuideView } from "@/lib/journeys/view";
import { GoalsProgress } from "./GoalsProgress";
import { ContinueSection, ExploreMore, NextStepCard } from "./GuideSections";
import { Opportunities } from "./Opportunities";
import { ExperienceCard } from "./ExperienceCard";
import type { StepActions } from "./StepRow";

/**
 * S4-01C guided home sections B–E and G, in the brief's order. Section F
 * (My activity) is the existing per-account view, rendered by the caller
 * between E and G.
 */

function useActions(onChanged: () => void): StepActions & { error: string | null } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    postJourney(body)
      .then(onChanged)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return { busy, act, error };
}

export function GuideTop({ view, onChanged }: { view: GuideView; onChanged: () => void }) {
  const actions = useActions(onChanged);
  const { guide } = view;
  return (
    <>
      <NextStepCard next={guide.next} />
      {actions.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {actions.error}
        </p>
      )}
      {/* S4-01D: before the checklist, so experienced customers can trim it first. */}
      <ExperienceCard guide={guide} actions={actions} />
      <GoalsProgress guide={guide} actions={actions} />
      <ContinueSection items={guide.continueItems} />
      <Opportunities sections={view.opportunities} relevant={view.opportunitiesRelevant} />
    </>
  );
}

export function GuideBottom({ view }: { view: GuideView }) {
  return <ExploreMore guide={view.guide} />;
}

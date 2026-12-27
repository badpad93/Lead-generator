"use client";

import { useId, type ReactNode } from "react";
import { firstUnmet, selectRecap, STEP_LABELS, STEPS, type Draft, type Step } from "@/lib/guidedOrder";

interface Props {
  draft: Draft;
  retention: "tab" | "memory";
  onStep: (step: Step) => void;
  children: ReactNode;
}

const RETENTION = {
  tab: "This tab can keep your equipment choice, step, and preferences for up to 30 minutes. After a reload you must re-enter contact and address details and review again.",
  memory: "Your answers are kept only while this journey stays open. After a reload you must enter them again.",
};
const BUTTON = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2";

/** Progress and recap around a caller-supplied step. */
export function GuidedOrderProgress({ draft, retention, onStep, children }: Props) {
  const recapId = useId();
  const current = STEPS.indexOf(draft.step);
  const reachable = firstUnmet(draft);
  const position = (i: number) => `Step ${i + 1} of ${STEPS.length}: ${STEP_LABELS[STEPS[i]]}`;

  return (
    <div className="space-y-6">
      <nav aria-label="Order progress">
        <ol aria-label="Order steps" className="space-y-1">
          {STEPS.map((step, i) => (
            <li key={step} aria-current={i === current ? "step" : undefined} className={i === current ? "font-bold" : ""}>
              <span>{position(i)}</span>
              {i === current && <span> (current)</span>}
              {i !== current && i < reachable && <span> (completed)</span>}
              {i !== current && i <= reachable && (
                <button type="button" className={`ml-2 ${BUTTON}`} onClick={() => onStep(step)} aria-label={`Go to step ${i + 1}: ${STEP_LABELS[step]}`}>
                  Go
                </button>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <p role="status" className="sr-only">{position(current)}</p>
      <div>{children}</div>
      {current > 0 && (
        <button type="button" className={BUTTON} onClick={() => onStep(STEPS[current - 1])}>
          Back to {STEP_LABELS[STEPS[current - 1]]}
        </button>
      )}
      <section aria-labelledby={recapId}>
        <h2 id={recapId}>Your recap</h2>
        <dl>
          {selectRecap(draft).map(({ step, value }) => (
            <div key={step}>
              <dt>{STEP_LABELS[step]}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p>This recap is not an order or a financing application. {RETENTION[retention]}</p>
      </section>
    </div>
  );
}

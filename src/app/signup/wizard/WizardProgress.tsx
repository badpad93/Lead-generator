import { Check } from "lucide-react";
import { WIZARD_STEP_TITLES } from "@/lib/experience/wizardSteps";

export type WizardStage = 1 | 2 | "done";

/**
 * "Step 1 of 2 — Your Information" with a two-part bar. The visible text is
 * what screen readers hear; "done" fills both parts (account created).
 */
export default function WizardProgress({ step }: { step: WizardStage }) {
  const reached = step === "done" ? WIZARD_STEP_TITLES.length + 1 : step;
  const current = step === "done" ? WIZARD_STEP_TITLES.length : step;
  return (
    <div className="mb-6" data-testid="wizard-progress" data-step={step}>
      <p className="text-xs font-semibold uppercase tracking-wider text-green-dark">
        {step === "done"
          ? "Account created"
          : `Step ${current} of ${WIZARD_STEP_TITLES.length} — ${WIZARD_STEP_TITLES[current - 1]}`}
      </p>
      <ol className="mt-2 grid grid-cols-2 gap-2" aria-hidden="true">
        {WIZARD_STEP_TITLES.map((title, i) => (
          <li key={title} className="flex flex-col gap-1.5">
            <span className={`h-1.5 rounded-full ${i < reached ? "bg-green-primary" : "bg-gray-200"}`} />
            <span className={`flex items-center gap-1 text-[11px] leading-tight sm:text-xs ${i < reached ? "text-navy" : "text-gray-400"}`}>
              {i < reached - 1 && <Check className="h-3 w-3 shrink-0" />}
              {title}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

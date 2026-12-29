import { Check } from "lucide-react";
import { WIZARD_STEP_TITLES } from "@/lib/experience/wizardSteps";

/** "Step 2 of 3" with a three-part bar. The text is what screen readers hear. */
export default function WizardProgress({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="mb-6" data-testid="wizard-progress" data-step={step}>
      <p className="text-xs font-semibold uppercase tracking-wider text-green-dark">
        Step {step} of {WIZARD_STEP_TITLES.length}
        <span className="sr-only">: {WIZARD_STEP_TITLES[step - 1]}</span>
      </p>
      <ol className="mt-2 grid grid-cols-3 gap-2" aria-hidden="true">
        {WIZARD_STEP_TITLES.map((title, i) => (
          <li key={title} className="flex flex-col gap-1.5">
            <span className={`h-1.5 rounded-full ${i < step ? "bg-green-primary" : "bg-gray-200"}`} />
            <span className={`flex items-center gap-1 text-[11px] leading-tight sm:text-xs ${i < step ? "text-navy" : "text-gray-400"}`}>
              {i < step - 1 && <Check className="h-3 w-3 shrink-0" />}
              {title}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

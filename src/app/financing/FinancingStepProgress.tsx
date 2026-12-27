import { WIZARD_STEPS } from "@/lib/financingWizard";

export default function FinancingStepProgress({ current }: { current: number }) {
  return (
    <nav aria-label="Application progress" className="mb-4">
      <p className="text-sm font-semibold text-gray-900 mb-2">
        Step {current + 1} of {WIZARD_STEPS.length}: {WIZARD_STEPS[current]}
      </p>
      <ol className="grid grid-cols-4 gap-2">
        {WIZARD_STEPS.map((name, i) => (
          <li
            key={name}
            aria-current={i === current ? "step" : undefined}
            className={`border-t-4 pt-1 text-[11px] ${i <= current ? "border-green-600 text-green-700" : "border-gray-200 text-gray-500"}`}
          >
            {name}
          </li>
        ))}
      </ol>
    </nav>
  );
}

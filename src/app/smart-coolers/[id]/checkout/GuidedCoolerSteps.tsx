"use client";

/** Presentation for guided checkout. A null step is direct checkout, where these add nothing. */
import { WIZARD_STEPS, stepProblem, type WizardOrder, type WizardPayment, type WizardStep } from "@/lib/coolerOrderWizard";

const TITLES: Record<WizardStep, string> = {
  contact: "Contact", delivery: "Delivery and deployment", payment: "Financing or pay in full",
  coffee: "Coffee (optional)", review: "Review your order", confirm: "Place your order",
};
const card = "rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-700";
const secondary = "rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700";

export function Stage({ on, step, children }: { on: WizardStep; step: WizardStep | null; children: React.ReactNode }) {
  return !step || step === on ? children : null;
}

export function StepHeading({ step }: { step: WizardStep | null }) {
  if (!step) return null;
  return (
    <>
      {/* The in-flow payment step replaces the floating financing button. */}
      <style>{`[data-testid="financing-fab"]{display:none}`}</style>
      <h2 aria-live="polite" className="text-sm font-bold text-gray-900">
        Step {WIZARD_STEPS.indexOf(step) + 1} of {WIZARD_STEPS.length}: {TITLES[step]}
      </h2>
    </>
  );
}

export function PaymentStage({ step, value, onChange }: { step: WizardStep | null; value: WizardPayment; onChange: (v: WizardPayment) => void }) {
  if (step !== "payment") return null;
  return (
    <fieldset className={`${card} space-y-3`}>
      <legend className="sr-only">Payment choice</legend>
      {([["financing", "Financing"], ["full", "Pay in full"]] as const).map(([option, text]) => (
        <label key={option} className="flex items-center gap-2">
          <input type="radio" name="payment" checked={value === option} onChange={() => onChange(option)} /> {text}
        </label>
      ))}
      {value === "financing" && (
        <p className="text-amber-700">Financing is coming soon here. No application is started and nothing is approved or charged.</p>
      )}
    </fieldset>
  );
}

export function CoffeeRecovery({ step, show, onRetry, onSkip }: { step: WizardStep | null; show: boolean; onRetry: () => void; onSkip: () => void }) {
  if (step !== "coffee" || !show) return null;
  return (
    <div role="alert" className={`${card} flex flex-wrap items-center gap-2`}>
      <p className="w-full">We couldn&apos;t load the coffee agreement, so coffee can&apos;t be added right now.</p>
      <button type="button" className={secondary} onClick={onRetry}>Retry</button>
      <button type="button" className={secondary} onClick={onSkip}>Skip coffee</button>
    </div>
  );
}

export function Review({ step, order, products, onEdit }: {
  step: WizardStep | null; order: WizardOrder; products: { id: string; name: string; price: number }[]; onEdit: (s: WizardStep) => void;
}) {
  if (step !== "review") return null;
  const { contact, delivery, coffee } = order;
  const picked = products.filter((p) => order.qty[p.id] > 0);
  const rows: [WizardStep, string[]][] = [
    ["contact", [contact.full_name, contact.email, contact.phone]],
    ["delivery", [
      `${delivery.delivery_address}, ${delivery.delivery_city}, ${delivery.delivery_state} ${delivery.delivery_zip}`,
      order.whiteGlove ? "White-glove delivery & install" : "Standard delivery",
      order.haulAway ? "Haul-away: yes" : "Haul-away: no",
    ]],
    ["payment", ["Pay in full"]],
    ["coffee", order.wantsCoffee ? [
      "Coffee service added",
      ...picked.map((p) => `${p.name} × ${order.qty[p.id]}: $${(p.price * order.qty[p.id]).toLocaleString()}`),
      coffee.same_as_delivery ? "" : `Ships to ${coffee.delivery_address} ${coffee.delivery_city} ${coffee.delivery_state} ${coffee.delivery_zip}`,
    ] : ["No coffee"]],
  ];
  return (
    <div className={`${card} space-y-3`} data-testid="order-review">
      {rows.map(([target, lines]) => (
        <div key={target} className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-gray-900">{TITLES[target]}</p>
            {lines.filter(Boolean).map((line) => <p key={line}>{line}</p>)}
          </div>
          <button type="button" className={secondary} aria-label={`Edit ${TITLES[target]}`} onClick={() => onEdit(target)}>Edit</button>
        </div>
      ))}
      <p className="text-xs text-gray-400">Amounts below are estimates; your invoice shows the final charges.</p>
    </div>
  );
}

/** Back and Continue never send the order. They lock while it is pending and go away once it is placed. */
export function StepNav({ step, status, order, onGo, onProblem }: {
  step: WizardStep | null; status: "idle" | "sending" | "done"; order: WizardOrder; onGo: (s: WizardStep) => void; onProblem: (message: string) => void;
}) {
  if (!step) return null;
  if (status === "done") return <p role="status" className={card}>Order placed. This checkout is complete.</p>;
  const at = WIZARD_STEPS.indexOf(step);
  function next(current: WizardStep) {
    const problem = stepProblem(current, order);
    if (problem) onProblem(problem);
    else onGo(WIZARD_STEPS[at + 1]);
  }
  return (
    <div className="flex justify-between gap-3">
      {at > 0 ? <button key="back" type="button" disabled={status === "sending"} className={`${secondary} disabled:opacity-50`} onClick={() => onGo(WIZARD_STEPS[at - 1])}>Back</button> : <span />}
      {step !== "confirm" && <button key={step} type="button" className={secondary} onClick={() => next(step)}>Continue</button>}
    </div>
  );
}

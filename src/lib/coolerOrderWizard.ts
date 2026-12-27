/** Pure progression and payload rules for smart-cooler checkout. Nothing here stores or sends. */
import { allCoffeeAcksChecked, isUsableCoffeeSnapshot } from "@/lib/agreements/coffeeSupplyPackage";

export const WIZARD_STEPS = ["contact", "delivery", "payment", "coffee", "review", "confirm"] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];
export type WizardPayment = "full" | "financing" | null;

export interface WizardOrder {
  contact: { full_name: string; email: string; phone: string };
  delivery: { delivery_address: string; delivery_city: string; delivery_state: string; delivery_zip: string };
  whiteGlove: boolean;
  haulAway: boolean;
  payment: WizardPayment;
  wantsCoffee: boolean;
  coffee: {
    business_name: string; num_locations: string; estimated_volume: string; notes: string; same_as_delivery: boolean;
    delivery_address: string; delivery_city: string; delivery_state: string; delivery_zip: string;
  };
  qty: Record<string, number>;
  acks: Record<string, boolean>;
  fol_signature: string;
  agreement: { version?: number; content_html: string } | null;
}

/** Null means direct checkout. */
export const firstStep = (guided: boolean): WizardStep | null => (guided ? "contact" : null);

// The browser's type=email rule; non-ASCII domains are checked in their punycode form.
const LABEL = "[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?";
const EMAIL = new RegExp(`^[\\w.!#$%&'*+/=?^\`{|}~-]+@${LABEL}(\\.${LABEL})*$`);

function validEmail(value: string) {
  const at = value.lastIndexOf("@") + 1;
  let domain = value.slice(at);
  if (/^[\p{L}\p{M}\p{N}.-]+$/u.test(domain) && /[^a-zA-Z0-9.-]/.test(domain)) {
    try { domain = new URL(`http://${domain}`).hostname; } catch { return false; }
  }
  return EMAIL.test(value.slice(0, at) + domain);
}

const filled = (values: string[]) => values.every((v) => v.trim().length > 0);

function coffeeProblem(o: WizardOrder): string | null {
  if (!o.wantsCoffee) return null;
  if (!isUsableCoffeeSnapshot(o.agreement)) return "The coffee agreement isn't available. Retry or skip coffee.";
  if (!allCoffeeAcksChecked(o.acks) || !filled([o.fol_signature])) return "Accept all three terms and sign, or skip coffee.";
  return null;
}

const CHECKS: Partial<Record<WizardStep, (o: WizardOrder) => string | null>> = {
  contact: ({ contact }) =>
    filled([contact.full_name]) && validEmail(contact.email.trim()) ? null : "Enter your full name and a valid email.",
  delivery: ({ delivery }) => (filled(Object.values(delivery)) ? null : "Enter the street address, city, state, and ZIP."),
  payment: ({ payment }) => {
    if (payment === "full") return null;
    return payment ? "Financing isn't available here yet. Choose pay in full to continue." : "Choose how you'd like to pay.";
  },
  coffee: coffeeProblem,
};

export const stepProblem = (step: WizardStep, order: WizardOrder): string | null => CHECKS[step]?.(order) ?? null;

/** Why a form submission must not send yet, and which step to show; null when it may send. */
export function submitGate(step: WizardStep | null, order: WizardOrder): { step: WizardStep; message: string | null } | null {
  if (!step) return null;
  if (step !== "confirm") return { step, message: null };
  const failed = WIZARD_STEPS.find((s) => stepProblem(s, order));
  return failed ? { step: failed, message: stepProblem(failed, order) } : null;
}

/** Coffee details after a guided add or skip: skipping discards selections and consent. */
export function coffeeAfterChoice<C>(wants: boolean, current: Pick<WizardOrder, "qty" | "acks"> & { coffee: C; signature: string }, empty: C) {
  return wants ? current : { coffee: empty, qty: {}, acks: {}, signature: "" };
}

function coffeePart({ contact, delivery, coffee, qty, acks, fol_signature, agreement }: WizardOrder) {
  const { same_as_delivery, delivery_address, delivery_city, delivery_state, delivery_zip, ...details } = coffee;
  const address = same_as_delivery ? delivery : { delivery_address, delivery_city, delivery_state, delivery_zip };
  const items = Object.entries(qty).filter(([, q]) => q > 0).map(([product_id, quantity]) => ({ product_id, quantity }));
  return {
    ...details, contact_name: contact.full_name, email: contact.email, phone: contact.phone,
    ...address, items, fol_signature, acks, fol_template_version: agreement?.version ?? null,
  };
}

/** The JSON body of the checkout request. */
export function checkoutPayload(order: WizardOrder) {
  return {
    ...order.contact, ...order.delivery,
    white_glove: order.whiteGlove, haul_away: order.haulAway,
    coffee_requested: order.wantsCoffee, coffee: order.wantsCoffee ? coffeePart(order) : undefined,
  };
}

import { describe, expect, it } from "vitest";
import { checkoutPayload, coffeeAfterChoice, firstStep, stepProblem, submitGate, type WizardOrder } from "./coolerOrderWizard";

const contact = { full_name: "Test Buyer", email: "buyer@example.test", phone: "" };
const delivery = { delivery_address: "1 Synthetic Way", delivery_city: "Austin", delivery_state: "TX", delivery_zip: "78701" };
const coffee = {
  business_name: "", num_locations: "", estimated_volume: "", notes: "", same_as_delivery: true,
  delivery_address: "ignored", delivery_city: "", delivery_state: "", delivery_zip: "",
};
const acks = {
  coffee_ack_exclusive_supply: true,
  coffee_ack_minimum_purchase: true,
  coffee_ack_shipping_service_return: true,
};
const machineOnly: WizardOrder = {
  contact, delivery, coffee, whiteGlove: true, haulAway: false, payment: "full",
  wantsCoffee: false, qty: {}, acks: {}, fol_signature: "", agreement: null,
};
const withCoffee: WizardOrder = {
  ...machineOnly, wantsCoffee: true, qty: { beans: 2, pods: 0 }, acks, fol_signature: "Test Buyer",
  agreement: { version: 7, content_html: "<p>Synthetic terms</p>" },
};

describe("progression", () => {
  it("starts guided checkout at contact and leaves direct checkout ungated", () => {
    expect(firstStep(true)).toBe("contact");
    expect(firstStep(false)).toBeNull();
    expect(submitGate(null, machineOnly)).toBeNull();
  });

  it("requires name, a valid email, and the delivery fields, but not phone", () => {
    expect(stepProblem("contact", machineOnly)).toBeNull();
    for (const bad of [{ full_name: " " }, { email: "" }, { email: "buyer@" }, { email: "a b@example.test" }]) {
      expect(stepProblem("contact", { ...machineOnly, contact: { ...contact, ...bad } })).not.toBeNull();
    }
    for (const field of Object.keys(delivery)) {
      expect(stepProblem("delivery", { ...machineOnly, delivery: { ...delivery, [field]: "" } })).not.toBeNull();
    }
  });

  it("rejects an overlong domain label on Continue and at the final guard", () => {
    const order = (domain: string) => ({ ...machineOnly, contact: { ...contact, email: `buyer@${domain}.test` } });
    for (const ok of ["a".repeat(63), "bücher"]) expect(stepProblem("contact", order(ok))).toBeNull();
    for (const bad of ["a".repeat(64), "ü".repeat(64)]) {
      expect(stepProblem("contact", order(bad))).not.toBeNull();
      expect(submitGate("confirm", order(bad))?.step).toBe("contact");
    }
  });

  it("requires an explicit pay-in-full choice", () => {
    expect(stepProblem("payment", { ...machineOnly, payment: null })).not.toBeNull();
    expect(stepProblem("payment", { ...machineOnly, payment: "financing" })).not.toBeNull();
  });

  it("requires a usable agreement, all three acknowledgments, and a signature for coffee", () => {
    expect(stepProblem("coffee", withCoffee)).toBeNull();
    const blocked: Partial<WizardOrder>[] = [{ agreement: null }, { agreement: { content_html: " " } }, { fol_signature: "  " }];
    for (const key of Object.keys(acks)) blocked.push({ acks: { ...acks, [key]: false } });
    for (const change of blocked) expect(stepProblem("coffee", { ...withCoffee, ...change })).not.toBeNull();
  });

  it("allows sending only from the final step, after rechecking earlier fields", () => {
    expect(submitGate("review", withCoffee)).toEqual({ step: "review", message: null });
    expect(submitGate("confirm", withCoffee)).toBeNull();
    expect(submitGate("confirm", { ...withCoffee, contact: { ...contact, email: "" } })?.step).toBe("contact");
  });
});

describe("payload and coffee clearing", () => {
  const base = { ...contact, ...delivery, white_glove: true, haul_away: false };

  it("keeps the legacy machine-only body, with no coffee or wizard fields", () => {
    expect(JSON.parse(JSON.stringify(checkoutPayload(machineOnly)))).toStrictEqual({ ...base, coffee_requested: false });
  });

  it("keeps the legacy coffee body", () => {
    expect(checkoutPayload(withCoffee)).toStrictEqual({
      ...base, coffee_requested: true,
      coffee: {
        business_name: "", num_locations: "", estimated_volume: "", notes: "",
        contact_name: "Test Buyer", email: "buyer@example.test", phone: "",
        ...delivery, items: [{ product_id: "beans", quantity: 2 }],
        fol_signature: "Test Buyer", acks, fol_template_version: 7,
      },
    });
  });

  it("discards consent on skip so re-adding starts unsigned", () => {
    const current = { coffee: { note: "x" }, qty: withCoffee.qty, acks, signature: "Test Buyer" };
    expect(coffeeAfterChoice(true, current, { note: "" })).toBe(current);
    const cleared = coffeeAfterChoice(false, current, { note: "" });
    expect(cleared).toEqual({ coffee: { note: "" }, qty: {}, acks: {}, signature: "" });
    expect(stepProblem("coffee", { ...withCoffee, acks: cleared.acks, fol_signature: cleared.signature })).not.toBeNull();
  });
});

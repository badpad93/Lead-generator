/**
 * S4-01D: what a customer tells us about where they are today ("I already
 * own vending equipment", ...). These are self-reported preferences kept in
 * the same acknowledged-milestone map as other customer statements. They
 * only tailor guidance: a fact can satisfy an informational step or make an
 * introductory step unnecessary. They never create equipment, location or
 * purchase records, grant a role, complete an approval, payment or
 * purchase, or imply that Vending Connector verified anything. Pure module.
 */
import type { GoalKey } from "./goals";
import type { MilestoneKey } from "./types";

export const EXPERIENCE_FACTS = ["operating_business", "owns_equipment", "has_location", "financing_not_needed"] as const satisfies readonly MilestoneKey[];
export type ExperienceFact = (typeof EXPERIENCE_FACTS)[number];
export type ExperienceSelection = Record<ExperienceFact, boolean>;

export const EXPERIENCE_COPY: Record<ExperienceFact, { label: string; effect: string }> = {
  operating_business: { label: "I'm already operating a vending business.", effect: "We'll skip the beginner introduction." },
  owns_equipment: { label: "I already own vending equipment.", effect: "Buying a first machine won't be listed as a step." },
  has_location: { label: "I already have a vending location.", effect: "Location assistance won't be listed as a step." },
  financing_not_needed: { label: "I don't need financing right now.", effect: "We won't suggest financing." },
};

/** Shown wherever the facts are collected or summarized. */
export const EXPERIENCE_DISCLOSURE =
  "Your answers only tailor your guidance. They don't add equipment, locations or purchases to your account, and Vending Connector hasn't verified them. Change them at any time.";

/** Step label when a fact makes a step unnecessary. */
export const NOT_NEEDED_LABEL: Record<ExperienceFact, string> = {
  operating_business: "Not needed: you already operate",
  owns_equipment: "Not needed: you already own equipment",
  has_location: "Not needed: you already have a location",
  financing_not_needed: "Not needed right now",
};

export function isExperienceFact(v: unknown): v is ExperienceFact {
  return typeof v === "string" && (EXPERIENCE_FACTS as readonly string[]).includes(v);
}

type Acknowledged = Partial<Record<MilestoneKey, string>>;

export function experienceFrom(acknowledged: Acknowledged | readonly MilestoneKey[]): ExperienceSelection {
  const has = Array.isArray(acknowledged)
    ? (f: ExperienceFact) => acknowledged.includes(f)
    : (f: ExperienceFact) => !!(acknowledged as Acknowledged)[f];
  return Object.fromEntries(EXPERIENCE_FACTS.map((f) => [f, has(f)])) as ExperienceSelection;
}

/** Applies a full or partial selection; untouched facts keep their timestamps. */
export function withExperience(acknowledged: Acknowledged, facts: Partial<ExperienceSelection>, now: string): Acknowledged {
  const next = { ...acknowledged };
  for (const f of EXPERIENCE_FACTS) {
    if (facts[f] === true) next[f] = next[f] ?? now;
    else if (facts[f] === false) delete next[f];
  }
  return next;
}

/** Untrusted request body → selection, or null if any value is malformed. */
export function parseExperience(raw: unknown): Partial<ExperienceSelection> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Partial<ExperienceSelection> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isExperienceFact(k) || typeof v !== "boolean") return null;
    out[k] = v;
  }
  return out;
}

/**
 * Suggested goals for someone who already operates: they are growing a
 * business, not starting one. Explicit goal choices are never changed.
 */
export function inferredForExperience(inferred: GoalKey[], facts: ExperienceSelection): GoalKey[] {
  if (!facts.operating_business) return inferred;
  const mapped = inferred.map((g) => (g === "start_business" ? "grow_business" : g));
  return mapped.filter((g, i) => mapped.indexOf(g) === i);
}

/** True when the customer's goals look like a beginner's although they say they already operate. */
export function suggestsGrowInstead(activeGoals: readonly GoalKey[], facts: ExperienceSelection): boolean {
  return facts.operating_business && activeGoals.includes("start_business") && !activeGoals.includes("grow_business");
}

export function selectedFacts(facts: ExperienceSelection): ExperienceFact[] {
  return EXPERIENCE_FACTS.filter((f) => facts[f]);
}

/** Goals where equipment, locations and financing matter (others never see the question). */
export const EXPERIENCE_GOALS: readonly GoalKey[] = ["start_business", "grow_business", "purchase_equipment", "obtain_financing", "explore_platform"];

export function asksAboutExperience(goals: readonly GoalKey[]): boolean {
  return goals.some((g) => EXPERIENCE_GOALS.includes(g));
}

export function sameExperience(a: ExperienceSelection, b: ExperienceSelection): boolean {
  return EXPERIENCE_FACTS.every((f) => a[f] === b[f]);
}

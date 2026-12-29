import { describe, expect, it } from "vitest";
import {
  asksAboutExperience, experienceFrom, inferredForExperience, parseExperience, suggestsGrowInstead, withExperience,
} from "./experience";
import { applyPreferenceAction, EMPTY_PREFERENCES, parsePreferenceAction, preferencesFromRow, preferencesToRow } from "./preferences";
import { journeyProgress } from "./progress";
import { buildGuide, type GuideInput } from "./guide";
import { context, evidence } from "./testkit";

/** S4-01D self-reported experience facts. Synthetic data only. */

const NONE = experienceFrom({});
const facts = (on: Partial<typeof NONE>) => ({ ...NONE, ...on });
const prefsWith = (acknowledged: Record<string, string>, skipped: Record<string, string> = {}) => ({ acknowledged, skipped });

describe("experience facts", () => {
  it("reads the four facts from acknowledged milestones and ignores others", () => {
    expect(experienceFrom({ owns_equipment: "t", reviewed_financing: "t" })).toEqual(facts({ owns_equipment: true }));
    expect(experienceFrom(["operating_business", "has_location"])).toEqual(facts({ operating_business: true, has_location: true }));
  });

  it("applies a selection, keeping earlier timestamps and other milestones", () => {
    const before = { owns_equipment: "2026-12-01", learned_how_it_works: "2026-12-02" };
    const after = withExperience(before, { owns_equipment: true, has_location: true, operating_business: false }, "2026-12-29");
    expect(after).toEqual({ owns_equipment: "2026-12-01", learned_how_it_works: "2026-12-02", has_location: "2026-12-29" });
    expect(withExperience(after, { owns_equipment: false }, "x")).not.toHaveProperty("owns_equipment");
  });

  it("rejects malformed or unknown facts", () => {
    expect(parseExperience({ owns_equipment: true })).toEqual({ owns_equipment: true });
    expect(parseExperience({ owns_equipment: "yes" })).toBeNull();
    expect(parseExperience({ approved_supplier: true })).toBeNull();
    expect(parseExperience(["owns_equipment"])).toBeNull();
    expect(parseExperience(null)).toBeNull();
  });

  it("is a preference action that round-trips through the stored row", () => {
    const action = parsePreferenceAction({ type: "set_experience", facts: { operating_business: true, financing_not_needed: true } });
    expect(action).toEqual({ type: "set_experience", facts: { operating_business: true, financing_not_needed: true } });
    expect(parsePreferenceAction({ type: "set_experience", facts: { admin: true } })).toBeNull();
    const result = applyPreferenceAction({ ...EMPTY_PREFERENCES, version: 1 }, action!, "2026-12-29T00:00:00Z");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = preferencesToRow(result.prefs);
    expect(row.acknowledged).toEqual({ operating_business: "2026-12-29T00:00:00Z", financing_not_needed: "2026-12-29T00:00:00Z" });
    // Nothing else changes: no goals, roles or other fields are touched.
    expect(row.active_goals).toEqual([]);
    expect(preferencesFromRow({ ...row, version: 2 })?.acknowledged).toEqual(row.acknowledged);
  });

  it("only asks customers whose goals involve equipment, locations or financing", () => {
    expect(asksAboutExperience(["start_business"])).toBe(true);
    expect(asksAboutExperience(["get_vending_services", "coffee_services"])).toBe(false);
    expect(asksAboutExperience([])).toBe(false);
  });
});

describe("tailored journeys", () => {
  it("drops beginner steps for someone already operating, without completing anything", () => {
    const p = journeyProgress("start_business", context(), prefsWith({ operating_business: "t", owns_equipment: "t", has_location: "t" }));
    const step = (id: string) => p.steps.find((s) => s.id === id)!;
    expect(step("learn")).toMatchObject({ state: "skipped", applicable: false, notNeeded: true, label: "Not needed: you already operate", canAcknowledge: false });
    // The purchase step is left out of the counts, never marked completed.
    expect(step("select_equipment")).toMatchObject({ state: "skipped", applicable: false, notNeeded: true, completedBy: null });
    expect(step("location_help")).toMatchObject({ applicable: false, notNeeded: true });
    // Informational review steps may be satisfied by what the customer said.
    expect(step("explore_equipment")).toMatchObject({ state: "completed", completedBy: "you" });
    expect(p.steps.filter((s) => s.completedBy === "records").map((s) => s.id)).toEqual(["account"]);
  });

  it("lets records win over a statement", () => {
    const ctx = context({ evidence: evidence({ purchases: { confirmed: 1 } }) });
    const p = journeyProgress("start_business", ctx, prefsWith({ owns_equipment: "t" }));
    expect(p.steps.find((s) => s.id === "select_equipment")).toMatchObject({ state: "completed", completedBy: "records", notNeeded: false });
  });

  it("marks financing not needed in every operator journey", () => {
    for (const goal of ["start_business", "grow_business", "purchase_equipment"] as const) {
      const step = journeyProgress(goal, context(), prefsWith({ financing_not_needed: "t" })).steps.find((s) => s.id === "financing");
      expect(step, goal).toMatchObject({ applicable: false, notNeeded: true, label: "Not needed right now" });
    }
  });

  it("restores the steps when the customer changes their answer", () => {
    const p = journeyProgress("start_business", context(), prefsWith({}));
    expect(p.steps.find((s) => s.id === "select_equipment")).toMatchObject({ state: "not_started", applicable: true, notNeeded: false });
  });

  it("suggests growing instead of starting for someone already operating", () => {
    expect(inferredForExperience(["start_business", "obtain_financing"], facts({ operating_business: true }))).toEqual(["grow_business", "obtain_financing"]);
    expect(inferredForExperience(["start_business", "grow_business"], facts({ operating_business: true }))).toEqual(["grow_business"]);
    expect(inferredForExperience(["start_business"], NONE)).toEqual(["start_business"]);
    expect(suggestsGrowInstead(["start_business"], facts({ operating_business: true }))).toBe(true);
    expect(suggestsGrowInstead(["start_business", "grow_business"], facts({ operating_business: true }))).toBe(false);
  });

  it("carries the facts into the guide and never changes explicit goals", () => {
    const input: GuideInput = {
      prefs: { ...EMPTY_PREFERENCES, activeGoals: ["start_business"], primaryGoal: "start_business", goalsUpdatedAt: "t", acknowledged: { operating_business: "t" } },
      legacyInterests: undefined, signupIntent: null, signupNext: null, evidence: evidence(), kind: "operator", capabilities: new Set(["operator_tools"]),
    };
    const g = buildGuide(input);
    expect(g.goals.active).toEqual(["start_business"]);
    expect(g.experience.operating_business).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  applyPreferenceAction, EMPTY_PREFERENCES, parsePreferenceAction, preferencesFromRow, preferencesToRow, type JourneyPreferences, type PreferenceAction,
} from "./preferences";

const NOW = "2026-12-29T12:00:00.000Z";

function apply(p: JourneyPreferences, a: PreferenceAction): JourneyPreferences {
  const r = applyPreferenceAction(p, a, NOW);
  if (!r.ok) throw new Error(r.error);
  return r.prefs;
}

describe("S4-01C goal management", () => {
  it("one selected goal becomes the primary automatically", () => {
    const p = apply(EMPTY_PREFERENCES, { type: "set_goals", goals: ["obtain_financing"], primary: null });
    expect(p.primaryGoal).toBe("obtain_financing");
    expect(p.goalsUpdatedAt).toBe(NOW);
  });

  it("keeps an explicit primary among several goals and allows none", () => {
    const p = apply(EMPTY_PREFERENCES, { type: "set_goals", goals: ["start_business", "obtain_financing"], primary: "obtain_financing" });
    expect(p.primaryGoal).toBe("obtain_financing");
    expect(apply(p, { type: "set_primary", goal: null }).primaryGoal).toBeNull();
    expect(applyPreferenceAction(p, { type: "set_primary", goal: "become_supplier" }, NOW).ok).toBe(false);
  });

  it("removing a goal keeps it as history and reactivating restores it", () => {
    let p = apply(EMPTY_PREFERENCES, { type: "set_goals", goals: ["start_business", "obtain_financing"], primary: "start_business" });
    p = apply(p, { type: "skip_step", goal: "start_business", step: "location_help" });
    p = apply(p, { type: "remove_goal", goal: "start_business" });
    expect(p.activeGoals).toEqual(["obtain_financing"]);
    expect(p.retiredGoals).toEqual(["start_business"]);
    expect(p.primaryGoal).toBe("obtain_financing");
    expect(p.skipped["start_business:location_help"]).toBe(NOW);
    p = apply(p, { type: "add_goal", goal: "start_business" });
    expect(p.activeGoals).toEqual(["obtain_financing", "start_business"]);
    expect(p.retiredGoals).toEqual([]);
    expect(p.skipped["start_business:location_help"]).toBe(NOW);
  });

  it("does not duplicate goals", () => {
    const p = apply(apply(EMPTY_PREFERENCES, { type: "add_goal", goal: "coffee_services" }), { type: "add_goal", goal: "coffee_services" });
    expect(p.activeGoals).toEqual(["coffee_services"]);
  });

  it("reorders only a permutation of the active goals", () => {
    const p = apply(EMPTY_PREFERENCES, { type: "set_goals", goals: ["start_business", "purchase_equipment"], primary: null });
    expect(apply(p, { type: "reorder", goals: ["purchase_equipment", "start_business"] }).activeGoals).toEqual(["purchase_equipment", "start_business"]);
    expect(applyPreferenceAction(p, { type: "reorder", goals: ["purchase_equipment"] }, NOW).ok).toBe(false);
  });

  it("skips and reactivates optional steps only", () => {
    const p = apply(EMPTY_PREFERENCES, { type: "skip_step", goal: "start_business", step: "resources" });
    expect(p.skipped).toHaveProperty("start_business:resources");
    expect(apply(p, { type: "unskip_step", goal: "start_business", step: "resources" }).skipped).toEqual({});
    expect(applyPreferenceAction(EMPTY_PREFERENCES, { type: "skip_step", goal: "start_business", step: "select_equipment" }, NOW).ok).toBe(false);
    expect(applyPreferenceAction(EMPTY_PREFERENCES, { type: "skip_step", goal: "start_business", step: "nope" }, NOW).ok).toBe(false);
  });

  it("acknowledgement is idempotent and reversible", () => {
    const once = apply(EMPTY_PREFERENCES, { type: "acknowledge", milestone: "learned_how_it_works" });
    const twice = applyPreferenceAction(once, { type: "acknowledge", milestone: "learned_how_it_works" }, "later");
    expect(twice.ok && twice.prefs.acknowledged.learned_how_it_works).toBe(NOW);
    expect(apply(once, { type: "unacknowledge", milestone: "learned_how_it_works" }).acknowledged).toEqual({});
  });

  it("dismisses and restores the checklist; skipping personalization is remembered", () => {
    const dismissed = apply(EMPTY_PREFERENCES, { type: "dismiss_checklist" });
    expect(dismissed.checklistDismissedAt).toBe(NOW);
    expect(apply(dismissed, { type: "restore_checklist" }).checklistDismissedAt).toBeNull();
    const skipped = apply(EMPTY_PREFERENCES, { type: "skip_personalization" });
    expect(skipped.personalizationSkippedAt).toBe(NOW);
    expect(apply(skipped, { type: "set_goals", goals: ["explore_platform"], primary: null }).personalizationSkippedAt).toBeNull();
  });
});

describe("S4-01C preference request parsing", () => {
  it("accepts well-formed actions", () => {
    expect(parsePreferenceAction({ type: "set_goals", goals: ["start_business"], primary: "start_business" })).toEqual({ type: "set_goals", goals: ["start_business"], primary: "start_business" });
    expect(parsePreferenceAction({ type: "acknowledge", milestone: "reviewed_financing" })).toEqual({ type: "acknowledge", milestone: "reviewed_financing" });
    expect(parsePreferenceAction({ type: "dismiss_checklist" })).toEqual({ type: "dismiss_checklist" });
  });

  it("rejects unknown goals, milestones, roles and types", () => {
    expect(parsePreferenceAction({ type: "set_goals", goals: ["start_business", "admin"] })).toBeNull();
    expect(parsePreferenceAction({ type: "set_goals", goals: ["start_business"], primary: "obtain_financing" })).toBeNull();
    expect(parsePreferenceAction({ type: "acknowledge", milestone: "financing_approved" })).toBeNull();
    expect(parsePreferenceAction({ type: "set_role", role: "admin" })).toBeNull();
    expect(parsePreferenceAction({ type: "toString" })).toBeNull();
    expect(parsePreferenceAction(null)).toBeNull();
    expect(parsePreferenceAction("set_goals")).toBeNull();
  });
});

describe("S4-01C stored rows", () => {
  it("round-trips and drops anything unknown", () => {
    const p = apply(EMPTY_PREFERENCES, { type: "set_goals", goals: ["start_business", "obtain_financing"], primary: "start_business" });
    const row = { ...preferencesToRow(p), version: 3 };
    expect(preferencesFromRow(row)).toEqual({ ...p, version: 3 });
    const dirty = preferencesFromRow({ active_goals: ["admin", "coffee_services"], primary_goal: "admin", acknowledged: { financing_approved: "t", reviewed_coffee: "t" }, skipped: { "start_business:select_equipment": "t", x: "t" }, version: "1" });
    expect(dirty).toMatchObject({ activeGoals: ["coffee_services"], primaryGoal: "coffee_services", acknowledged: { reviewed_coffee: "t" }, skipped: {}, version: 0 });
    expect(preferencesFromRow(null)).toBeNull();
  });
});

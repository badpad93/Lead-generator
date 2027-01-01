import { describe, expect, it } from "vitest";
import { emptyPreviews } from "@/lib/discovery/previewShapes";
import { buildGuide, crmGoalSummary, type GuideInput } from "./guide";
import { goalFromIntent, inferGoals, resolveGoals } from "./inference";
import { categoriesFor, selectOpportunities } from "./opportunities";
import { EMPTY_PREFERENCES } from "./preferences";
import { evidence } from "./testkit";

function input(over: Partial<GuideInput> = {}): GuideInput {
  return {
    prefs: null, legacyInterests: undefined, signupIntent: null, signupNext: null,
    evidence: evidence(), kind: "operator", capabilities: new Set(["operator_tools"]), ...over,
  };
}

describe("S4-01C intent recognition", () => {
  it("maps signup intent and original destination to a goal", () => {
    expect(goalFromIntent("financing", null)).toBe("obtain_financing");
    expect(goalFromIntent(null, "/machines-for-sale/abc")).toBe("purchase_equipment");
    expect(goalFromIntent(null, "/vending-trader/browse?state=TX")).toBe("purchase_equipment");
    expect(goalFromIntent(null, "/vending-trader/sell")).toBe("sell_equipment");
    expect(goalFromIntent(null, "/post-route")).toBe("sell_equipment");
    expect(goalFromIntent(null, "/placement/onboarding")).toBe("become_locator");
    expect(goalFromIntent(null, "/coffeeshop")).toBeNull();
    expect(goalFromIntent(null, "/dashboard")).toBeNull();
  });

  it("infers goals from the customer's own records, without duplicates", () => {
    const goals = inferGoals({ signupIntent: "financing", signupNext: "/financing", evidence: evidence({ financing: { status: "submitted" } }), kind: "operator", capabilities: new Set() });
    expect(goals).toEqual(["obtain_financing"]);
    const busy = inferGoals({ signupIntent: null, signupNext: null, evidence: evidence({ purchases: { confirmed: 2 }, vendingRequests: { total: 1 } }), kind: "operator", capabilities: new Set() });
    // Operators post requests for other locations; that is not wanting vending service.
    expect(busy).toEqual(["grow_business", "purchase_equipment"]);
    const requester = inferGoals({ signupIntent: null, signupNext: null, evidence: evidence({ vendingRequests: { total: 1 } }), kind: "coffee_customer", capabilities: new Set() });
    expect(requester).toEqual(["get_vending_services"]);
    expect(inferGoals({ signupIntent: null, signupNext: null, evidence: evidence(), kind: "business", capabilities: new Set() })).toEqual(["get_vending_services"]);
  });

  it("explicit goals override inferred ones, which become suggestions", () => {
    const prefs = { ...EMPTY_PREFERENCES, activeGoals: ["coffee_services" as const], primaryGoal: "coffee_services" as const, goalsUpdatedAt: "t" };
    const r = resolveGoals(prefs, ["start_business"], ["obtain_financing", "coffee_services"]);
    expect(r).toMatchObject({ active: ["coffee_services"], source: "explicit", suggestions: ["obtain_financing"] });
  });

  it("removed goals are not re-suggested", () => {
    const prefs = { ...EMPTY_PREFERENCES, retiredGoals: ["obtain_financing" as const], goalsUpdatedAt: "t" };
    expect(resolveGoals(prefs, undefined, ["obtain_financing"])).toMatchObject({ active: [], source: "none", suggestions: [] });
  });

  it("legacy Sprint 2 interests count as the customer's choice", () => {
    expect(resolveGoals(null, ["business_vending"], ["obtain_financing"])).toMatchObject({ active: ["get_vending_services"], primary: "get_vending_services", source: "explicit" });
  });

  it("without choices, inferred goals are suggested journeys led by intent", () => {
    expect(resolveGoals(null, undefined, ["purchase_equipment", "obtain_financing"])).toMatchObject({ active: ["purchase_equipment", "obtain_financing"], primary: "purchase_equipment", source: "suggested" });
    // At most two unconfirmed journeys at once; the rest are offered as suggestions.
    expect(resolveGoals(null, undefined, ["grow_business", "obtain_financing", "sell_equipment"])).toMatchObject({
      active: ["grow_business", "obtain_financing"], suggestions: ["sell_equipment"], source: "suggested",
    });
    expect(resolveGoals(null, undefined, [])).toMatchObject({ active: [], source: "none" });
  });
});

describe("S4-01C next action", () => {
  it("asks a customer with no signal to choose goals", () => {
    const g = buildGuide(input());
    expect(g.goals.source).toBe("none");
    expect(g.journeys).toEqual([]);
    expect(g.next).toMatchObject({ kind: "discover", href: "/dashboard/goals", cta: "Choose My Goals" });
    expect(g.next.reason).toBeTruthy();
  });

  it("puts action required first", () => {
    const ev = evidence({ workflows: { attention: [{ id: "w1", title: "Smart cooler installation", status: "waiting_on_customer", href: "/account/workflows/w1" }], total: 1, open: 1 } });
    const g = buildGuide(input({ evidence: ev, prefs: { ...EMPTY_PREFERENCES, activeGoals: ["start_business"], primaryGoal: "start_business", goalsUpdatedAt: "t" } }));
    expect(g.next).toMatchObject({ kind: "action_required", href: "/account/workflows/w1" });
  });

  it("then resumable work, then the primary journey", () => {
    const prefs = { ...EMPTY_PREFERENCES, activeGoals: ["become_supplier" as const], primaryGoal: "become_supplier" as const, goalsUpdatedAt: "t" };
    const draft = buildGuide(input({ prefs, kind: "supplier", evidence: evidence({ supplier: { status: "draft" } }) }));
    expect(draft.next).toMatchObject({ kind: "resume", href: "/manufacturer/apply" });
    const fresh = buildGuide(input({ prefs: { ...prefs, activeGoals: ["obtain_financing"], primaryGoal: "obtain_financing" } }));
    expect(fresh.next).toMatchObject({ kind: "journey", goal: "obtain_financing" });
  });

  it("never recommends a second financing application", () => {
    const prefs = { ...EMPTY_PREFERENCES, activeGoals: ["obtain_financing" as const], primaryGoal: "obtain_financing" as const, goalsUpdatedAt: "t", acknowledged: { reviewed_financing: "t" } };
    const g = buildGuide(input({ prefs, evidence: evidence({ profile: { complete: true }, financing: { status: "reviewing" } }) }));
    expect(g.next.href).not.toBe("/financing");
    expect(g.journeys[0].steps.find((s) => s.id === "apply")?.state).toBe("completed");
  });

  it("falls back to a real opportunity, then discovery", () => {
    const prefs = { ...EMPTY_PREFERENCES, activeGoals: ["explore_platform" as const], primaryGoal: "explore_platform" as const, goalsUpdatedAt: "t",
      acknowledged: { learned_how_it_works: "t", reviewed_equipment: "t", reviewed_locations: "t", reviewed_services: "t", reviewed_financing: "t" } as const };
    const previews = emptyPreviews();
    previews.machines = { count: 2, items: [{ id: "m1", title: "Combo machine", typeLabel: null, condition: null, place: "TX", imageUrl: null }] };
    const opportunities = selectOpportunities(["explore_platform"], previews);
    const withInventory = buildGuide(input({ prefs: { ...prefs, skipped: { "explore_platform:choose": "t" } }, opportunities }));
    expect(withInventory.next).toMatchObject({ kind: "opportunity", href: "/machines-for-sale" });
    const none = buildGuide(input({ prefs: { ...prefs, skipped: { "explore_platform:choose": "t" } }, opportunities: [] }));
    expect(none.next).toMatchObject({ kind: "complete" });
  });
});

describe("S4-01C opportunities", () => {
  it("maps goals to categories deterministically and shows only live inventory", () => {
    expect(categoriesFor(["purchase_equipment", "grow_business"])).toEqual(["smartCoolers", "usedMachines", "machines", "locations", "routes"]);
    expect(categoriesFor(["sell_equipment"])).toEqual([]);
    expect(selectOpportunities(["grow_business"], emptyPreviews())).toEqual([]);
    const previews = emptyPreviews();
    previews.usedMachines = { count: 3, items: [{ id: "u1", title: "AMS 39", typeLabel: null, condition: "Good", place: "TX", imageUrl: null }] };
    expect(selectOpportunities(["purchase_equipment"], previews)).toEqual([
      { category: "usedMachines", title: "Used machines on Vending Trader", href: "/vending-trader/browse", cta: "Browse used machines", count: 3 },
    ]);
  });
});

describe("S4-01C CRM summary", () => {
  it("uses the dashboard calculation and exposes no answers", () => {
    const prefs = { ...EMPTY_PREFERENCES, activeGoals: ["obtain_financing" as const, "purchase_equipment" as const], primaryGoal: "obtain_financing" as const, goalsUpdatedAt: "t" };
    const guide = buildGuide(input({ prefs, evidence: evidence({ financing: { status: "submitted" } }) }));
    const crm = crmGoalSummary(guide, "2026-12-20T00:00:00Z");
    expect(crm.primary).toBe("Obtain Financing");
    expect(crm.interests).toEqual(["Purchase Equipment"]);
    expect(crm.journeys[0]).toMatchObject({ completed: guide.journeys[0].completed, applicable: guide.journeys[0].applicable, percent: guide.journeys[0].percent, primary: true });
    expect(crm.journeys[0].milestones).toContain("Complete your pre-qualification application");
    expect(JSON.stringify(crm)).not.toMatch(/income|citizenship|bankrupt|lien|judgment|ssn/i);
  });
});

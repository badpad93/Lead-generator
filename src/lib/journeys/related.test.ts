import { describe, expect, it } from "vitest";
import { exploreGoals, MAX_RELATED, RELATED_HREFS, relatedServices, type RelatedInput } from "./related";
import { experienceFrom } from "./experience";
import { buildGuide } from "./guide";
import { EMPTY_PREFERENCES } from "./preferences";
import { evidence, pageExists } from "./testkit";
import type { GoalKey } from "./goals";

/** S4-01D contextual recommendations. Synthetic data only. */

const input = (goals: GoalKey[], over: Partial<RelatedInput> = {}): RelatedInput => ({
  goals, retired: [], facts: experienceFrom({}), evidence: evidence(), ...over,
});
const ids = (i: RelatedInput) => relatedServices(i).map((r) => r.id);

describe("related services", () => {
  it("pairs equipment buyers with financing, Vending Trader and location help", () => {
    expect(ids(input(["purchase_equipment"]))).toEqual(["financing", "vending_trader", "location_help"]);
  });

  it("pairs business customers with smart coolers, workplace coffee and operators", () => {
    expect(ids(input(["get_vending_services"]))).toEqual(["smart_coolers", "workplace_coffee", "operators"]);
  });

  it("puts the primary goal's pairings first and never shows more than three", () => {
    const r = relatedServices(input(["grow_business", "start_business"]));
    expect(r.length).toBeLessThanOrEqual(MAX_RELATED);
    expect(r[0].id).toBe("locations");
  });

  it("respects 'I don't need financing' and existing applications", () => {
    expect(ids(input(["purchase_equipment"], { facts: experienceFrom({ financing_not_needed: "t" }) }))).not.toContain("financing");
    expect(ids(input(["purchase_equipment"], { evidence: evidence({ financing: { status: "submitted" } }) }))).not.toContain("financing");
  });

  it("never recommends a goal that is active or that the customer removed", () => {
    expect(ids(input(["purchase_equipment", "obtain_financing"]))).not.toContain("financing");
    expect(ids(input(["start_business"], { retired: ["purchase_equipment"] }))).not.toContain("equipment");
  });

  it("drops location help once the customer has a location or a request", () => {
    expect(ids(input(["start_business"], { facts: experienceFrom({ has_location: "t" }) }))).not.toContain("location_help");
    expect(ids(input(["start_business"], { evidence: evidence({ workflows: { locationRequest: "w1" } }) }))).not.toContain("location_help");
  });

  it("recommends nothing for journeys with no relevant pairing", () => {
    expect(relatedServices(input(["become_locator"]))).toEqual([]);
    expect(relatedServices(input([]))).toEqual([]);
  });

  it("links only to pages that exist", () => {
    for (const href of RELATED_HREFS) expect(pageExists(href), href).toBe(true);
  });
});

describe("explore goals", () => {
  it("leaves out active, removed and already-settled goals", () => {
    const i = { ...input(["purchase_equipment"], { retired: ["sell_equipment"], evidence: evidence({ financing: { status: "approved" } }) }), suggestions: [] };
    const out = exploreGoals(i);
    expect(out).not.toContain("purchase_equipment");
    expect(out).not.toContain("sell_equipment");
    expect(out).not.toContain("obtain_financing");
  });

  it("does not suggest starting a business to someone already operating", () => {
    expect(exploreGoals({ ...input(["grow_business"], { facts: experienceFrom({ operating_business: "t" }) }), suggestions: [] })).not.toContain("start_business");
  });

  it("lists suggestions first", () => {
    expect(exploreGoals({ ...input([]), suggestions: ["become_locator"] })[0]).toBe("become_locator");
  });
});

describe("guide continue items", () => {
  it("does not repeat the next step under Continue where you left off", () => {
    const g = buildGuide({
      prefs: { ...EMPTY_PREFERENCES, activeGoals: ["grow_business"], primaryGoal: "grow_business", goalsUpdatedAt: "t" },
      legacyInterests: undefined, signupIntent: null, signupNext: null, kind: "operator", capabilities: new Set(["operator_tools"]),
      evidence: evidence({ workflows: { attention: [{ id: "w1", title: "Smart cooler installation", status: "waiting_on_customer", href: "/account/workflows/w1" }], open: 1, total: 1 } }),
    });
    expect(g.next.title).toBe("Smart cooler installation");
    expect(g.resumables).toHaveLength(1);
    expect(g.continueItems).toHaveLength(0);
  });
});

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INTEREST_KEYS } from "@/lib/experience/interests";
import { GOAL_KEYS, GOALS, goalsFromInterests, isGoal, sanitizeGoals } from "./goals";
import { JOURNEYS } from "./catalog";
import { isMilestone } from "./types";

describe("S4-01C goal catalogue", () => {
  it("offers exactly the ten approved goals with the approved copy", () => {
    expect(GOAL_KEYS).toHaveLength(10);
    expect(GOALS.start_business.statement).toBe("I want to start my own vending business.");
    expect(GOALS.grow_business.description).toBe("Find new locations, expand your equipment and explore acquisition opportunities.");
    expect(GOALS.get_vending_services.statement).toBe("I want vending machines at my business.");
    expect(GOALS.purchase_equipment.description).toBe("Explore vending machines, smart coolers and other equipment options.");
    expect(GOALS.obtain_financing.statement).toBe("I need financing.");
    expect(GOALS.sell_equipment.statement).toBe("I want to sell a machine or vending route.");
    expect(GOALS.become_locator.description).toBe("Learn how to help operators find new vending locations.");
    expect(GOALS.become_supplier.statement).toBe("I'm a supplier or distributor.");
    expect(GOALS.coffee_services.description).toBe("Explore coffee equipment, products and workplace coffee solutions.");
    expect(GOALS.explore_platform.statement).toBe("I'm just exploring.");
    for (const k of GOAL_KEYS) expect(GOALS[k].key).toBe(k);
  });

  it("rejects unknown goals and de-duplicates in order", () => {
    expect(isGoal("start_business")).toBe(true);
    expect(isGoal("admin")).toBe(false);
    expect(sanitizeGoals(["coffee_services", "admin", "coffee_services", 3, "start_business"])).toEqual(["coffee_services", "start_business"]);
    expect(sanitizeGoals("start_business")).toEqual([]);
  });

  it("carries every Sprint 2 interest forward to a goal", () => {
    expect(goalsFromInterests([...INTEREST_KEYS])).toEqual(
      expect.arrayContaining(["start_business", "grow_business", "purchase_equipment", "become_locator", "coffee_services", "get_vending_services", "become_supplier"]),
    );
    expect(goalsFromInterests(["find_locations", "grow_business"])).toEqual(["grow_business"]);
    expect(goalsFromInterests(["offer_coffee", "workplace_coffee"])).toEqual(["coffee_services"]);
    expect(goalsFromInterests(null)).toEqual([]);
  });
});

describe("S4-01C journey definitions", () => {
  it("defines a journey for every goal with unique, internal steps", () => {
    for (const goal of GOAL_KEYS) {
      const def = JOURNEYS[goal];
      expect(def.goal).toBe(goal);
      expect(def.steps.length).toBeGreaterThan(2);
      const ids = def.steps.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const s of def.steps) {
        expect(s.href.startsWith("/")).toBe(true);
        expect(s.href.startsWith("//")).toBe(false);
        expect(s.title && s.description && s.cta).toBeTruthy();
      }
    }
  });

  it("only lets customers mark informational milestones, never authoritative events", () => {
    const authoritative = /approv|payment|paid|purchase|sign|publish|submit|order/i;
    for (const goal of GOAL_KEYS) {
      for (const s of JOURNEYS[goal].steps) {
        for (const m of [s.milestone, ...(s.alsoCompletedBy ?? []), s.skippedBy].filter(Boolean)) {
          expect(isMilestone(m)).toBe(true);
          expect(String(m)).not.toMatch(authoritative);
        }
      }
    }
  });

  it("keeps approval, purchase and application steps record-only", () => {
    const recordOnly: Array<[keyof typeof JOURNEYS, string]> = [
      ["purchase_equipment", "purchase"], ["obtain_financing", "apply"], ["obtain_financing", "decision"],
      ["become_locator", "approval"], ["become_locator", "apply"], ["become_supplier", "approval"],
      ["sell_equipment", "review"], ["coffee_services", "agreement"], ["get_vending_services", "request"],
    ];
    for (const [goal, id] of recordOnly) {
      const step = JOURNEYS[goal].steps.find((s) => s.id === id);
      expect(step, `${goal}:${id}`).toBeDefined();
      expect(step?.milestone).toBeUndefined();
      expect(step?.alsoCompletedBy).toBeUndefined();
      expect(step?.optional).toBeFalsy();
    }
  });
});

describe("S4-01C journey links", () => {
  /** Resolve an app path to a page file, allowing dynamic segments like [slug]. */
  function pageExists(path: string): boolean {
    const segments = path.split(/[?#]/)[0].split("/").filter(Boolean);
    let dirs = [join(process.cwd(), "src/app")];
    for (const seg of segments) {
      dirs = dirs.flatMap((d) => {
        if (!existsSync(d)) return [];
        const exact = join(d, seg);
        const dynamic = readdirSync(d).filter((e) => /^\[[^.\]]+\]$/.test(e)).map((e) => join(d, e));
        return [exact, ...dynamic].filter((p) => existsSync(p));
      });
    }
    return dirs.some((d) => existsSync(join(d, "page.tsx")));
  }

  it("every step links to a real page that does not bounce signed-in customers", () => {
    for (const goal of GOAL_KEYS) {
      for (const s of JOURNEYS[goal].steps) {
        expect(pageExists(s.href), `${goal}:${s.id} → ${s.href}`).toBe(true);
        // /services redirects to the homepage, which sends signed-in visitors to /dashboard.
        expect(s.href.split(/[?#]/)[0]).not.toBe("/services");
      }
    }
  });
});

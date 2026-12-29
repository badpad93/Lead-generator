import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildGuide, type GuideInput } from "@/lib/journeys/guide";
import { EMPTY_PREFERENCES } from "@/lib/journeys/preferences";
import { evidence } from "@/lib/journeys/testkit";
import { GoalsProgress } from "./GoalsProgress";
import { ContinueSection, ExploreMore, NextStepCard, welcomeLine } from "./GuideSections";
import { Opportunities } from "./Opportunities";

/** Synthetic data only: rendering of the S4-01C guided home sections. */

const noop = { busy: false, act: () => undefined };

function guide(over: Partial<GuideInput> = {}) {
  return buildGuide({ prefs: null, legacyInterests: undefined, signupIntent: null, signupNext: null, evidence: evidence(), kind: "operator", capabilities: new Set(["operator_tools"]), ...over });
}

const withGoals = (goals: GuideInput["prefs"]) => guide({ prefs: goals });
const prefs = (active: string[], primary: string | null = null, extra = {}) =>
  ({ ...EMPTY_PREFERENCES, activeGoals: active, primaryGoal: primary, goalsUpdatedAt: "t", ...extra }) as GuideInput["prefs"];

describe("S4-01C guided home rendering", () => {
  it("invites a customer without goals to choose them", () => {
    const g = guide();
    const html = renderToStaticMarkup(createElement(GoalsProgress, { guide: g, actions: noop }));
    expect(html).toContain("Let&#x27;s personalize your experience.");
    expect(html).toContain('href="/dashboard/goals"');
    expect(html).toContain("Choose My Goals");
    expect(welcomeLine(g)).toMatch(/set up your account/);
  });

  it("shows the next step with its reason and a single call to action", () => {
    const g = withGoals(prefs(["obtain_financing"]));
    const html = renderToStaticMarkup(createElement(NextStepCard, { next: g.next }));
    expect(html).toContain("Your Next Step");
    expect(html).toContain(g.next.reason);
    expect(html).toContain(`href="${g.next.href}"`);
  });

  it("expands the primary journey and collapses the others", () => {
    const g = withGoals(prefs(["start_business", "obtain_financing"], "obtain_financing"));
    const html = renderToStaticMarkup(createElement(GoalsProgress, { guide: g, actions: noop }));
    const first = html.indexOf('data-goal="obtain_financing"');
    const second = html.indexOf('data-goal="start_business"');
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(second);
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
    expect(html).toContain("Primary goal");
    expect(html).toMatch(/\d+ of \d+ steps complete/);
  });

  it("says a finished checklist is complete", () => {
    const ev = evidence({ profile: { complete: true }, financing: { status: "approved" }, purchases: { confirmed: 1 } });
    const g = guide({ prefs: prefs(["obtain_financing"], null, { acknowledged: { reviewed_financing: "t" } }), evidence: ev });
    const html = renderToStaticMarkup(createElement(GoalsProgress, { guide: g, actions: noop }));
    expect(html).toContain("You&#x27;ve completed your getting-started checklist.");
    expect(welcomeLine(g)).toBe("You're all caught up on Obtain Financing.");
  });

  it("hides the checklist when dismissed, with a way back", () => {
    const g = withGoals(prefs(["start_business"], null, { checklistDismissedAt: "t" }));
    const html = renderToStaticMarkup(createElement(GoalsProgress, { guide: g, actions: noop }));
    expect(html).toContain("Show checklist");
    expect(html).not.toContain('data-testid="journey"');
  });

  it("never shows an empty carousel: no inventory gives alternatives, no relevance hides the section", () => {
    const empty = renderToStaticMarkup(createElement(Opportunities, { sections: [], relevant: true }));
    expect(empty).toContain('data-empty="true"');
    expect(empty).not.toContain("preview-");
    expect(renderToStaticMarkup(createElement(Opportunities, { sections: [], relevant: false }))).toBe("");
  });

  it("lists only real resumable work and other goals to explore", () => {
    expect(renderToStaticMarkup(createElement(ContinueSection, { items: [] }))).toBe("");
    const g = withGoals(prefs(["start_business"]));
    const html = renderToStaticMarkup(createElement(ExploreMore, { guide: g }));
    expect(html).toContain("/dashboard/goals?add=");
    expect(html).not.toContain('data-goal="start_business"');
  });
});

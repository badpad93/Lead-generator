import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildGuide, type GuideInput } from "@/lib/journeys/guide";
import { EMPTY_PREFERENCES } from "@/lib/journeys/preferences";
import { evidence } from "@/lib/journeys/testkit";
import { relatedItems } from "@/lib/journeys/related";
import type { HomeSummary } from "@/lib/experience/home";
import SubmissionConfirmation from "@/app/components/experience/SubmissionConfirmation";
import MarketplaceEmpty from "@/app/components/experience/MarketplaceEmpty";
import OperatorHomeView from "@/app/dashboard/home/OperatorHome";
import { ExperienceCard } from "./ExperienceCard";
import { ExploreMore } from "./GuideSections";
import { GoalsProgress } from "./GoalsProgress";

/** S4-01D rendering: synthetic data only. */

const noop = { busy: false, act: () => undefined };
const guide = (active: string[], acknowledged: Record<string, string> = {}, over: Partial<GuideInput> = {}) =>
  buildGuide({
    prefs: { ...EMPTY_PREFERENCES, activeGoals: active, primaryGoal: null, goalsUpdatedAt: "t", acknowledged } as GuideInput["prefs"],
    legacyInterests: undefined, signupIntent: null, signupNext: null, evidence: evidence(), kind: "operator", capabilities: new Set(["operator_tools"]), ...over,
  });
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("where you are today card", () => {
  it("invites the answers and shows nothing for goals where they don't matter", () => {
    expect(html(createElement(ExperienceCard, { guide: guide(["start_business"]), actions: noop }))).toContain("Already in the vending business?");
    expect(html(createElement(ExperienceCard, { guide: guide(["coffee_services"]), actions: noop }))).toBe("");
  });

  it("repeats the answers as self-reported and suggests growing instead of starting", () => {
    const out = html(createElement(ExperienceCard, { guide: guide(["start_business"], { operating_business: "t", owns_equipment: "t" }), actions: noop }));
    expect(out).toContain("I already own vending equipment");
    expect(out).toContain("Self-reported");
    expect(out).toContain("/dashboard/goals?add=grow_business");
    expect(out).toContain(">Change<");
  });

  it("shows not-needed steps as one quiet line with a way to change the answer", () => {
    const out = html(createElement(GoalsProgress, { guide: guide(["start_business"], { owns_equipment: "t" }), actions: noop }));
    const row = /<li[^>]*data-step="select_equipment"[^>]*>.*?<\/li>/.exec(out)?.[0] ?? "";
    expect(row).toContain('data-not-needed="true"');
    expect(row).toContain("Not needed: you already own equipment");
    expect(row).toContain('href="#experience"');
    expect(row).not.toContain("Mark as done");
    // Only screen readers hear "Not started"; there is no visible chip for it.
    expect(out).not.toContain(">Not started<");
    expect(out).toContain('<span class="sr-only">Not started: </span>');
  });
});

describe("explore more", () => {
  it("pairs services with the goal and leaves out financing the customer said they don't need", () => {
    const out = html(createElement(ExploreMore, { guide: guide(["purchase_equipment"]) }));
    expect(out).toContain('data-related="financing"');
    expect(out).toContain('data-related="vending_trader"');
    const declined = html(createElement(ExploreMore, { guide: guide(["purchase_equipment"], { financing_not_needed: "t" }) }));
    expect(declined).not.toContain('data-related="financing"');
    expect(declined).not.toContain('data-goal="obtain_financing"');
  });
});

describe("operator activity", () => {
  const home = (counts: Partial<NonNullable<HomeSummary["operator"]>>) => ({
    kind: "operator", capabilities: ["operator_tools"], locatorState: null, storefrontSlug: null, firstName: "Synthetic", interests: [], onboarded: true, locatorNotice: null, featured: false,
    operator: { savedLocations: 0, openLocationRequests: 3, listings: 0, equipmentPurchases: 1, placementContracts: 0, activeOrders: [], financing: null, ...counts },
  }) as HomeSummary;

  it("keeps the catalog card even at zero", () => {
    const out = html(createElement(OperatorHomeView, { h: home({ equipmentPurchases: 0, placementContracts: 2 }) }));
    expect(out).toContain("Browse equipment");
    expect(out).toContain("Placement contracts");
    expect(out).not.toContain("Active listings");
  });

  it("shows only counts above zero and never 'You've saved 0'", () => {
    const out = html(createElement(OperatorHomeView, { h: home({}) }));
    expect(out).toContain("Equipment purchased");
    expect(out).not.toContain("Placement contracts");
    expect(out).not.toContain("Saved locations");
    expect(out).not.toContain("saved 0");
    expect(out).toContain("Save the ones you like");
  });
});

describe("submission confirmation", () => {
  const out = html(createElement(SubmissionConfirmation, {
    title: "Your request was submitted",
    lead: "Our team reviews every request.",
    summary: [{ label: "Business", value: "Synthetic Snacks LLC" }],
    next: ["We review your request.", "You can check its status from your account."],
    primary: { label: "Back to my dashboard", href: "/dashboard" },
    related: relatedItems(["equipment"]),
  }));

  it("says what was sent, what happens next, where to go and how to get help", () => {
    expect(out).toContain("Synthetic Snacks LLC");
    expect(out).toContain("What happens next");
    expect(out).toContain('href="/dashboard"');
    expect(out).toContain('href="tel:');
    expect(out).toContain('data-related="equipment"');
  });

  it("does not promise outcomes", () => {
    expect(out).not.toMatch(/approved|guarantee|within \d+ (hours|days)/i);
  });
});

describe("empty marketplace", () => {
  it("offers real next steps and no invented inventory", () => {
    const out = html(createElement(MarketplaceEmpty, {
      testId: "x", title: "Looking for a specific location?", body: "Explore other opportunities.",
      actions: [{ label: "Request location help", href: "/request-location" }, { label: "Clear all filters", onClick: () => undefined }],
    }));
    expect(out).toContain('href="/request-location"');
    expect(out).toContain("Clear all filters");
    expect(out).not.toMatch(/waitlist|coming soon|\d+ (operators|locations) waiting/i);
  });
});

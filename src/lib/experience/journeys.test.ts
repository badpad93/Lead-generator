import { describe, expect, it } from "vitest";
import { JOURNEYS, JOURNEY_LIST } from "./journeys";
import { AUDIENCES } from "./useCases";
import { serviceBySlug } from "./services";
import { readIntent } from "./returnPath";

const copyOf = (j: (typeof JOURNEY_LIST)[number]) =>
  JSON.stringify([j.title, j.lead, j.options.map((o) => [o.title, o.description, o.points, o.cta.label]), j.sections]);

describe("customer journeys", () => {
  it("offers the three journeys with the options the owner asked for", () => {
    expect(JOURNEY_LIST.map((j) => j.slug)).toEqual(["get-locations", "get-vending", "become-a-locator"]);
    expect(JOURNEYS["get-locations"].options.map((o) => o.title)).toEqual([
      "Browse available locations",
      "Purchase eligible leads",
      "Request location assistance",
      "Hire a locator",
    ]);
    expect(JOURNEYS["get-vending"].options.map((o) => o.id)).toEqual(["request", "coffee", "equipment", "operators"]);
    expect(JOURNEYS["become-a-locator"].sections.map((s) => s.id)).toEqual(["how", "requirements", "approval"]);
  });

  it("routes every option into an existing workflow, each to its own page", () => {
    const existing = ["/marketplace", "/browse-requests", "/request-location", "/locators", "/post-request", "/coffee/apply", "/smart-coolers", "/browse-operators", "/placement"];
    for (const j of JOURNEY_LIST) {
      const hrefs = j.options.map((o) => o.cta.href);
      expect(new Set(hrefs).size, j.slug).toBe(hrefs.length);
      for (const h of hrefs) expect(existing, `${j.slug} → ${h}`).toContain(h);
    }
  });

  it("keeps the four original primary destinations on get-locations", () => {
    expect(Object.fromEntries(JOURNEYS["get-locations"].options.map((o) => [o.id, o.cta.href]))).toEqual({
      browse: "/marketplace",
      leads: "/browse-requests",
      assistance: "/request-location",
      locator: "/locators",
    });
    expect(JOURNEYS["get-locations"].options.find((o) => o.id === "leads")?.cta.label).toBe("See open requests");
  });

  it("offers a guest preview only on the get-locations leads option", () => {
    const previews: unknown[] = [];
    for (const j of JOURNEY_LIST) {
      for (const o of j.options) if (o.guestPreview) previews.push([j.slug, o.id, o.guestPreview]);
    }
    expect(previews).toEqual([["get-locations", "leads", { label: "Preview location opportunities", href: "/explore#locations" }]]);
  });

  it("says buying a lead unlocks details, not a placement", () => {
    const leads = JOURNEYS["get-locations"].options.find((o) => o.id === "leads");
    expect(leads?.description).toContain("unlocks the location's full details, not a guaranteed placement");
  });

  it("signs up with a real intent and returns to a safe destination", () => {
    for (const j of JOURNEY_LIST) {
      expect(serviceBySlug(j.signup.intent), j.slug).toBeTruthy();
      expect(readIntent({ intent: j.signup.intent, next: j.signup.next }).next).toBe(j.signup.next);
    }
  });

  it("states no prices, quotas or promises, and keeps approvals as they are", () => {
    for (const j of JOURNEY_LIST) expect(copyOf(j), j.slug).not.toMatch(/\$|%|free leads|instant approval|we guarantee/i);
    expect(copyOf(JOURNEYS["get-locations"])).toContain("not a guaranteed placement");
    expect(copyOf(JOURNEYS["get-vending"])).toContain("approved automatically"); // coffee, as the code does
    expect(copyOf(JOURNEYS["get-vending"])).toContain("Our team reviews your request"); // vending requests are reviewed
    const locator = copyOf(JOURNEYS["become-a-locator"]);
    for (const step of ["W-9", "driver's license", "Placement Provider Agreement", "pending approval"]) expect(locator).toContain(step);
    expect(locator).not.toMatch(/training/i); // no training system exists yet
  });

  it("each audience on the homepage and How It Works leads to its journey", () => {
    expect(AUDIENCES.map((a) => a.hub.href)).toEqual(JOURNEY_LIST.map((j) => `/${j.slug}`));
  });
});

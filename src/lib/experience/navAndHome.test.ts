import { describe, expect, it } from "vitest";
import { guestNavigation, groupIsActive } from "./guestNav";
import { hideFinancingFab } from "./chrome";
import { attentionItems, recommendations, type HomeSummary } from "./home";
import { SERVICES } from "./services";

function home(over: Partial<HomeSummary>): HomeSummary {
  return {
    kind: "operator", capabilities: ["operator_tools", "storefront_setup"], firstName: "Sam", interests: [], onboarded: true,
    locatorNotice: null, storefrontSlug: null, ...over,
  } as HomeSummary;
}

describe("guest navigation", () => {
  it("lists every service journey and no account-only pages", () => {
    const nav = guestNavigation();
    const services = nav.find((g) => g.label === "Services");
    expect(services?.items?.map((i) => i.href)).toEqual(SERVICES.map((s) => `/services/${s.slug}`));
    const hrefsOf = (g: (typeof nav)[number]) => (g.href ? [g.href] : (g.items ?? []).map((i) => i.href));
    const hrefs = nav.flatMap(hrefsOf);
    for (const h of hrefs) expect(h).not.toMatch(/^\/(dashboard|admin|sales|coffee\/orders|placement\/)/);
    expect(nav.length).toBeLessThanOrEqual(7);
  });

  it("marks the group that owns the current page", () => {
    const [services, marketplace] = guestNavigation();
    expect(groupIsActive(services, "/services/coffee")).toBe(true);
    expect(groupIsActive(marketplace, "/services/coffee")).toBe(false);
    expect(groupIsActive({ label: "Home", href: "/dashboard" }, "/dashboard/profile")).toBe(true);
    expect(groupIsActive({ label: "Support", href: "tel:+18888511462" }, "/")).toBe(false);
  });
});

describe("financing button placement", () => {
  it("stays off operational screens and on public pages", () => {
    for (const p of ["/dashboard", "/coffee/orders", "/placement/contracts", "/admin", "/sales/leads", "/welcome", "/signup", "/join", "/complete-account", "/auth/callback"]) expect(hideFinancingFab(p)).toBe(true);
    for (const p of ["/machines-for-sale", "/smart-coolers", "/browse-requests"]) expect(hideFinancingFab(p)).toBe(false);
  });

  it("stays off the homepage and service journeys, which keep one call to action", () => {
    for (const p of ["/", "/services/financing", "/services/coffee"]) expect(hideFinancingFab(p)).toBe(true);
  });
});

describe("home recommendations", () => {
  it("follow from stated interests and stop once the account has the capability", () => {
    const wantsCoffee = home({ interests: ["offer_coffee"] });
    expect(recommendations(wantsCoffee).map((r) => r.key)).toContain("coffee");
    const enrolled = home({ interests: ["offer_coffee"], capabilities: ["operator_tools", "coffee_program", "coffee_ordering", "storefront_owner"] });
    expect(recommendations(enrolled).map((r) => r.key)).not.toContain("coffee");
  });

  it("show nothing without a reason and never more than two", () => {
    expect(recommendations(home({}))).toEqual([]);
    const many = home({ interests: ["offer_coffee", "sell_locations", "find_locations", "sell_products"], operator: { placementContracts: 0 } as HomeSummary["operator"] });
    expect(recommendations(many)).toHaveLength(2);
  });

  it("only link to pages that exist for the person", () => {
    const supplierAlready = home({ interests: ["sell_products"], capabilities: ["supplier"], kind: "supplier" });
    expect(recommendations(supplierAlready)).toEqual([]);
  });
});

describe("attention items", () => {
  it("collect orders waiting on the customer and unpaid coffee orders", () => {
    const items = attentionItems({
      operator: { activeOrders: [
        { id: "w1", title: "Cooler install", status: "waiting_on_customer", href: "/account/workflows/w1", date: null },
        { id: "w2", title: "Machine", status: "in_progress", href: "/account/workflows/w2", date: null },
      ] } as unknown as HomeSummary["operator"],
      coffee: { recentOrders: [{ id: "c1", title: "CO-1", status: "awaiting_payment", href: "/coffee/orders/c1", date: null }] } as unknown as HomeSummary["coffee"],
    });
    expect(items.map((i) => i.id)).toEqual(["w1", "c1"]);
    expect(attentionItems({})).toEqual([]);
  });
});

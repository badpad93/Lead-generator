import { describe, it, expect } from "vitest";
import { resolveCapabilities, type CapabilityFacts } from "./model";
import { buildNavigation, navHrefs, MAX_PRIMARY_GROUPS } from "./navigation";

const ADDR = { phone: "555-0100", address: "1 Test Way", city: "Austin", state: "TX", zip: "78701" };

function facts(over: Partial<CapabilityFacts> = {}): CapabilityFacts {
  return {
    role: "operator",
    isAdmin: false,
    locatorStatus: null,
    profile: ADDR,
    coffeeAccessEnabled: false,
    storefrontOwnerStatus: null,
    storefrontEnrolledSlug: null,
    placementPartnerActive: false,
    manufacturerStatus: null,
    leadGeneratorAccess: false,
    ...over,
  };
}

const nav = (over: Partial<CapabilityFacts>) => {
  const r = resolveCapabilities(facts(over));
  return { r, n: buildNavigation(r), hrefs: navHrefs(buildNavigation(r)), labels: buildNavigation(r).groups.map((g) => g.label) };
};

describe("capability resolver", () => {
  it("plain operator: operator tools, storefront setup offered, no coffee program", () => {
    const { r, labels } = nav({});
    expect(r.kind).toBe("operator");
    expect(r.capabilities).toEqual(expect.arrayContaining(["operator_tools", "storefront_setup"]));
    expect(r.capabilities).not.toContain("coffee_program");
    expect(labels).toEqual(["Home", "Equipment", "Locations", "Financing", "Orders", "Resources"]);
  });

  it("operator with coffee and a storefront gets one integrated Coffee section", () => {
    const { r, n, labels } = nav({ coffeeAccessEnabled: true, storefrontOwnerStatus: "approved" });
    expect(r.capabilities).toEqual(expect.arrayContaining(["coffee_program", "coffee_ordering", "storefront_owner"]));
    expect(labels).toEqual(["Home", "Equipment", "Locations", "Coffee", "Financing", "Orders", "Resources"]);
    const coffee = n.groups.find((g) => g.label === "Coffee")!.items!.map((i) => i.href);
    expect(coffee).toEqual(expect.arrayContaining(["/coffee", "/coffee/orders", "/coffee/storefront", "/coffee/storefront/customers"]));
  });

  it("operator with an active placement-partner record also gets locator work inside Locations", () => {
    const { r, hrefs, labels } = nav({ placementPartnerActive: true });
    expect(r.kind).toBe("operator");
    expect(r.capabilities).toEqual(expect.arrayContaining(["locator_tools", "placement_partner"]));
    expect(labels.length).toBeLessThanOrEqual(MAX_PRIMARY_GROUPS);
    expect(hrefs).toEqual(expect.arrayContaining(["/placement/contracts", "/placement/earnings"]));
  });

  it("approved locator: locator navigation, no operator tools", () => {
    const { r, labels, hrefs } = nav({ role: "locator", locatorStatus: "approved" });
    expect(r.kind).toBe("locator");
    expect(r.capabilities).toContain("locator_tools");
    expect(r.capabilities).not.toContain("operator_tools");
    expect(labels).toEqual(["Home", "Operator Requests", "Available Locations", "My Locations", "Earnings", "Resources"]);
    expect(hrefs).not.toContain("/financing");
  });

  it.each(["pending_approval", "rejected", "changes_requested"])("locator %s gets no locator tools", (status) => {
    const { r, hrefs } = nav({ role: "locator", locatorStatus: status });
    expect(r.kind).toBe("locator");
    expect(r.capabilities).toContain("locator_applicant");
    expect(r.capabilities).not.toContain("locator_tools");
    expect(hrefs).not.toEqual(expect.arrayContaining(["/placement/contracts"]));
    expect(hrefs).not.toContain("/placement/earnings");
  });

  it("incomplete locator application links to finishing it", () => {
    const { r, hrefs } = nav({ role: "locator", locatorStatus: "pending_approval", profile: { phone: "", address: "", city: "", state: "", zip: "" } });
    expect(r.locatorState).toBe("incomplete");
    expect(hrefs).toContain("/complete-profile");
  });

  it("coffee-only customer: ordering, history and program; nothing operational", () => {
    const { r, labels, hrefs } = nav({ role: "customer", coffeeAccessEnabled: true });
    expect(r.kind).toBe("coffee_customer");
    expect(r.capabilities).not.toContain("coffee_program");
    expect(labels).toEqual(["Home", "Order Coffee", "Order History", "My Program", "Account"]);
    expect(hrefs).not.toEqual(expect.arrayContaining(["/smart-coolers", "/financing", "/browse-requests"]));
  });

  it("storefront-enrolled customer is locked to their storefront and never offered a program", () => {
    const { r, n } = nav({ role: "customer", storefrontEnrolledSlug: "acme" });
    expect(r.storefrontLocked).toBe(true);
    expect(n.home).toBe("/coffee/o/acme");
    expect(navHrefs(n)).not.toContain("/coffee/agreement");
    expect(n.secondary.map((i) => i.href)).not.toContain("/dashboard/profile");
  });

  it("approved supplier gets the supplier experience; a draft application changes nothing", () => {
    expect(nav({ role: "operator", manufacturerStatus: "approved" }).r.kind).toBe("supplier");
    expect(nav({ role: "operator", manufacturerStatus: "draft" }).r.kind).toBe("operator");
    expect(nav({ role: "operator", manufacturerStatus: "draft" }).r.capabilities).not.toContain("supplier_applicant");
    const applying = nav({ role: "requestor", manufacturerStatus: "submitted" });
    expect(applying.r.kind).toBe("supplier");
    expect(applying.hrefs).not.toContain("/manufacturer/orders");
  });

  it("business requesting vending", () => {
    const { r, hrefs } = nav({ role: "location_manager" });
    expect(r.kind).toBe("business");
    expect(hrefs).toEqual(expect.arrayContaining(["/post-request", "/browse-operators"]));
    expect(hrefs).not.toContain("/smart-coolers");
  });

  it("staff see CRM; only admins see Admin", () => {
    const sales = nav({ role: "sales" });
    expect(sales.r.kind).toBe("staff");
    expect(sales.hrefs).toContain("/sales");
    expect(sales.hrefs).not.toContain("/admin");
    const admin = nav({ role: "admin", isAdmin: true });
    expect(admin.r.kind).toBe("admin");
    expect(admin.hrefs).toEqual(expect.arrayContaining(["/sales", "/admin"]));
  });

  it("no input other than verified facts exists: an unknown role grants nothing special", () => {
    const { r } = nav({ role: "something_else" });
    expect(r.capabilities).toEqual([]);
  });

  it("every account type stays within seven primary groups and has secondary support", () => {
    const variants: Partial<CapabilityFacts>[] = [
      {}, { coffeeAccessEnabled: true, storefrontOwnerStatus: "approved", placementPartnerActive: true, leadGeneratorAccess: true },
      { role: "admin", isAdmin: true, coffeeAccessEnabled: true, storefrontOwnerStatus: "pending" },
      { role: "locator", locatorStatus: "approved" }, { role: "customer", coffeeAccessEnabled: true }, { role: "location_manager" },
    ];
    for (const v of variants) {
      const n = buildNavigation(resolveCapabilities(facts(v)));
      expect(n.groups.length).toBeLessThanOrEqual(MAX_PRIMARY_GROUPS);
      expect(n.secondary.some((i) => i.href.startsWith("tel:"))).toBe(true);
      expect(new Set(navHrefs(n)).size).toBe(navHrefs(n).length);
    }
  });
});

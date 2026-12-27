import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HomeSummary, RecentItem } from "@/lib/experience/home";
import OperatorHomeView from "./OperatorHome";

/** Established operators can reach the catalog with or without orders in progress. */
const ORDER: RecentItem = {
  id: "synthetic-order",
  title: "Synthetic cooler order",
  status: "in_progress",
  href: "/account/workflows/synthetic-order",
  date: null,
};

function render(activeOrders: RecentItem[]): string {
  const h: HomeSummary = {
    kind: "operator",
    capabilities: ["operator_tools"],
    locatorState: null,
    storefrontSlug: null,
    firstName: "Synthetic",
    interests: [],
    onboarded: true,
    locatorNotice: null,
    featured: false,
    operator: {
      savedLocations: 2,
      openLocationRequests: 4,
      listings: 1,
      equipmentPurchases: 37,
      placementContracts: 5,
      activeOrders,
      financing: null,
    },
  };
  return renderToStaticMarkup(createElement(OperatorHomeView, { h }));
}

/** Every link with its href, visible text and inner markup. */
function links(html: string) {
  return [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/g)].map(([, attrs, inner]) => ({
    href: /href="([^"]*)"/.exec(attrs)?.[1],
    attrs,
    inner,
    text: inner.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
  }));
}

describe.each([
  { state: "no active orders", orders: [] as RecentItem[] },
  { state: "an active order", orders: [ORDER] },
])("established operator home with $state", ({ orders }) => {
  const html = render(orders);
  const all = links(html);

  it("makes the whole equipment card one link to the catalog", () => {
    expect(html).toContain('data-testid="home-established-operator"');
    const cards = all.filter((l) => l.text.includes("Equipment purchased"));
    expect(cards).toHaveLength(1);
    expect(cards[0].href).toBe("/smart-coolers");
    expect(cards[0].text).toBe("37 Equipment purchased Browse equipment");
    expect(cards[0].inner).not.toMatch(/<(a|button|input|select|textarea)\b|tabindex/);
    expect(cards[0].attrs).not.toContain("tabindex");
  });

  it("offers the catalog action exactly once and keeps order status", () => {
    expect(html.match(/Browse equipment/g)).toHaveLength(1);
    expect(all.filter((l) => l.href === "/smart-coolers")).toHaveLength(1);
    expect(all.find((l) => l.text === "Order status")?.href).toBe("/account/workflows");
  });

  it("shows the empty message or the supplied order links", () => {
    expect(html.includes("Nothing in progress right now.")).toBe(orders.length === 0);
    for (const order of orders) {
      expect(all.find((l) => l.href === order.href)?.text).toContain(order.title);
    }
  });
});

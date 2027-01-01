import { describe, expect, it } from "vitest";
import { QUICK_PATHS } from "./quickPaths";
import { guestNavigation } from "./guestNav";
import { usesJoinPage } from "./joinContexts";
import { pageExists } from "@/lib/journeys/testkit";

/** S4-01D homepage quick paths and guest navigation links. */

describe("homepage quick paths", () => {
  it("covers every first-visit journey once", () => {
    expect(QUICK_PATHS.map((p) => p.id)).toEqual(["start", "grow", "equipment", "financing", "locations", "vending", "sell", "locator"]);
    expect(new Set(QUICK_PATHS.map((p) => p.href)).size).toBe(QUICK_PATHS.length);
  });

  it("links only to real pages, public or behind the contextual signup", () => {
    // Public in src/proxy.ts; the rest must get the contextual signup page and come back.
    const PUBLIC = ["/how-it-works", "/get-locations", "/smart-coolers", "/services/financing", "/explore", "/get-vending", "/become-a-locator"];
    for (const p of QUICK_PATHS) {
      expect(pageExists(p.href), p.href).toBe(true);
      const path = p.href.split(/[?#]/)[0];
      if (!PUBLIC.includes(path)) expect(usesJoinPage(path), p.href).toBe(true);
    }
  });
});

describe("guest navigation links", () => {
  const items = guestNavigation().flatMap((g) => (g.href ? [{ label: g.label, href: g.href }] : (g.items ?? [])));

  it("has no broken or duplicate links", () => {
    for (const i of items) expect(pageExists(i.href), i.href).toBe(true);
    expect(new Set(items.map((i) => i.href)).size).toBe(items.length);
    // /machines-for-sale only redirects to /smart-coolers, behind a signup wall.
    expect(items.map((i) => i.href)).not.toContain("/machines-for-sale");
  });

  it("keeps new equipment, used equipment and selling apart in the Equipment group", () => {
    const group = (label: string) => guestNavigation().find((g) => g.label === label)?.items?.map((i) => [i.label, i.href]);
    expect(group("Equipment")).toEqual([
      ["Shop New Machines", "/explore#machines"],
      ["AI Smart Coolers", "/smart-coolers"],
      ["Vending Trader", "/vending-trader"],
      ["Sell Your Machine", "/vending-trader/sell"],
    ]);
    expect(group("Marketplace")?.map(([, href]) => href)).toEqual(["/routes-for-sale", "/browse-requests", "/browse-operators"]);
  });
});

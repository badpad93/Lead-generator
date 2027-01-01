/**
 * Search and share metadata for public pages (Sprint 3). Every public
 * marketing page names its own canonical URL and share card; the root
 * layout no longer supplies a canonical, which had made every page without
 * one point search engines at the homepage. Account, checkout and
 * onboarding screens are marked noindex. Descriptions repeat what each
 * page already says. Pure module.
 */
import type { Metadata } from "next";
import { SITE_NAME, socialMetadata } from "@/lib/experience/socialMetadata";

/** Public marketing page. The root layout's title template adds the brand to the tab title. */
export function publicPageMetadata(path: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    ...socialMetadata({ title: `${title} | ${SITE_NAME}`, description, path }),
  };
}

/** Account, checkout and onboarding screens: never indexed and no canonical of their own. */
export function privatePageMetadata(title: string): Metadata {
  return { title, robots: { index: false, follow: false }, alternates: null };
}

const TRADER_TITLE = "Buy & Sell Used Vending Machines | Vending Trader";
const TRADER_DESCRIPTION =
  "Explore pre-owned vending machines and list your used vending equipment for sale through Vending Trader, powered by Vending Connector.";

export const PUBLIC_PAGE_METADATA = {
  "/smart-coolers": publicPageMetadata(
    "/smart-coolers",
    "Smart Coolers & AI Vending Machines",
    "AI-powered smart coolers and vending machines. Customers tap, grab, and go — autonomous retail that runs any space around the clock.",
  ),
  "/locators": publicPageMetadata(
    "/locators",
    "Hire a Vending Locator",
    "Choose a locator (or any available specialist), tell us your location needs, and we'll start securing placements for your machines. Charged by the hour, billed weekly.",
  ),
  // S4-02A: its own brand ends the title, so the template's is left off.
  "/vending-trader": {
    ...publicPageMetadata(
      "/vending-trader",
      "Buy & Sell Used Vending Machines",
      TRADER_DESCRIPTION,
    ),
    title: { absolute: TRADER_TITLE },
    ...socialMetadata({ title: TRADER_TITLE, description: TRADER_DESCRIPTION, path: "/vending-trader" }),
  },
  "/careers": publicPageMetadata(
    "/careers",
    "Careers",
    "Join the Vending Connector team. Help us revolutionize the vending industry and grow with us.",
  ),
  "/privacy-policy": publicPageMetadata(
    "/privacy-policy",
    "Privacy Policy",
    "What information Vending Connector collects, how we use it, and your rights regarding that information.",
  ),
  "/eula": publicPageMetadata(
    "/eula",
    "End-User License Agreement",
    "The license agreement that governs your use of Vending Connector.",
  ),
} satisfies Record<string, Metadata>;

export type PublicPagePath = keyof typeof PUBLIC_PAGE_METADATA;

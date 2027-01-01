/**
 * S4-01D homepage "I want to…" bar: the eight things a first-time visitor
 * can do here, each linked to the existing page for it, so the range is
 * clear before any scrolling. Public pages are linked directly; account
 * pages go through the contextual signup and back. Pure module.
 */
export interface QuickPath {
  id: string;
  label: string;
  href: string;
  /** Matches a service icon in ServiceIcon. */
  icon: string;
}

export const QUICK_PATHS: QuickPath[] = [
  { id: "start", label: "Start a business", href: "/how-it-works#ten-ten-ten", icon: "ten-ten-ten" },
  { id: "grow", label: "Grow my business", href: "/get-locations", icon: "location-services" },
  { id: "equipment", label: "Buy equipment", href: "/smart-coolers", icon: "ai-vending" },
  { id: "financing", label: "Get financing", href: "/services/financing", icon: "financing" },
  { id: "locations", label: "Find locations", href: "/explore#locations", icon: "location-marketplace" },
  { id: "vending", label: "Vending for my business", href: "/get-vending", icon: "business-vending" },
  { id: "sell", label: "Sell equipment", href: "/vending-trader/sell", icon: "equipment" },
  { id: "locator", label: "Become a locator", href: "/become-a-locator", icon: "locators" },
];

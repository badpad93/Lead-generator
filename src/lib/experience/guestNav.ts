/**
 * Navigation for signed-out visitors: the service journeys, the marketplace
 * (buy and, since S4-01D, sell), the three customer journeys and How It
 * Works. Sign in and Create Account sit beside it. Pure module.
 */
import type { NavGroup } from "@/lib/capabilities/navigation";
import { SERVICES } from "./services";
import { JOURNEY_LIST } from "./journeys";

export function guestNavigation(): NavGroup[] {
  return [
    {
      label: "Services",
      items: SERVICES.map((s) => ({ label: s.title, href: `/services/${s.slug}`, description: s.summary })),
    },
    {
      label: "Marketplace",
      items: [
        { label: "Smart Coolers", href: "/smart-coolers", description: "AI vending and grab-and-go coolers" },
        // S4-01D: /machines-for-sale sends guests to sign up and then on to
        // /smart-coolers (listed above); the public preview shows the listings.
        { label: "Machines for Sale", href: "/explore#machines", description: "Pre-owned equipment from other operators" },
        { label: "Routes for Sale", href: "/routes-for-sale", description: "Established vending routes and businesses" },
        { label: "Available Locations", href: "/browse-requests", description: "Locations looking for an operator" },
        { label: "Operator Directory", href: "/browse-operators", description: "Find a vending operator" },
        { label: "Sell a Machine", href: "/post-machine", description: "List equipment you no longer need" },
      ],
    },
    {
      label: "Get Started",
      items: JOURNEY_LIST.map((j) => ({ label: j.title, href: `/${j.slug}`, description: j.navDescription })),
    },
    { label: "Financing", href: "/financing" },
    { label: "How It Works", href: "/how-it-works" },
  ];
}

/** True when the current path belongs to this group (for the active style). */
export function groupIsActive(g: NavGroup, pathname: string): boolean {
  const hrefs = g.href ? [g.href] : (g.items ?? []).map((i) => i.href);
  return hrefs.some((h) => h !== "/" && !h.startsWith("tel:") && (pathname === h || pathname.startsWith(`${h}/`)));
}

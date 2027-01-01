/**
 * Navigation for signed-out visitors: the service journeys, equipment (new,
 * used and selling), the routes and locations marketplace, the three customer journeys and How It
 * Works. Sign in and Create Account sit beside it. Pure module.
 */
import { equipmentItems, type NavGroup } from "@/lib/capabilities/navigation";
import { SERVICES } from "./services";
import { JOURNEY_LIST } from "./journeys";

export function guestNavigation(): NavGroup[] {
  return [
    {
      label: "Services",
      items: SERVICES.map((s) => ({ label: s.title, href: `/services/${s.slug}`, description: s.summary })),
    },
    // Equipment Financing is under Services and the Financing link, so it isn't a third copy here.
    { label: "Equipment", items: equipmentItems() },
    {
      label: "Marketplace",
      items: [
        { label: "Routes for Sale", href: "/routes-for-sale", description: "Established vending routes and businesses" },
        { label: "Available Locations", href: "/browse-requests", description: "Locations looking for an operator" },
        { label: "Operator Directory", href: "/browse-operators", description: "Find a vending operator" },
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

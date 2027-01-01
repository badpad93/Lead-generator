/**
 * Marketplace categories shown in the public discovery experience.
 * Each one is backed by an existing, working marketplace or service; the
 * href is the real page (gated pages show the contextual sign-up prompt to
 * anonymous visitors). Copy describes what the platform actually does.
 */

export type CategoryId = "locations" | "smart-coolers" | "machines" | "vending-trader" | "routes" | "coffee" | "locators";

export interface MarketplaceCategory {
  id: CategoryId;
  title: string;
  blurb: string;
  cta: string;
  href: string;
  /** ServiceIcon key. */
  icon: string;
  /** Label for the live count, e.g. "195 open requests". */
  countLabel?: (n: number) => string;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export const MARKETPLACE_CATEGORIES: readonly MarketplaceCategory[] = [
  {
    id: "locations",
    title: "Location Opportunities",
    blurb: "Businesses asking for vending machines at their location. Operators unlock the details lead by lead.",
    cta: "Find Opportunities",
    href: "/browse-requests",
    icon: "location-marketplace",
    countLabel: (n) => plural(n, "open request", "open requests"),
  },
  {
    id: "smart-coolers",
    title: "AI Smart Coolers",
    blurb: "Grab-and-go smart coolers and AI vending machines for modern locations.",
    cta: "View Smart Coolers",
    href: "/smart-coolers",
    icon: "ai-vending",
    countLabel: (n) => plural(n, "model", "models"),
  },
  {
    id: "machines",
    title: "New Vending Machines",
    blurb: "New machines from manufacturers and sellers, reviewed before they're listed.",
    cta: "Shop New Machines",
    href: "/machines-for-sale",
    icon: "equipment",
    countLabel: (n) => plural(n, "machine listed", "machines listed"),
  },
  {
    id: "vending-trader",
    title: "Vending Trader",
    blurb: "Buy and sell used vending machines. Every listing is reviewed before it's published.",
    cta: "Explore Vending Trader",
    href: "/vending-trader",
    icon: "vending-trader",
    countLabel: (n) => plural(n, "used machine listed", "used machines listed"),
  },
  {
    id: "routes",
    title: "Established Routes",
    blurb: "Existing vending routes for sale, reviewed by our team before buyers see them.",
    cta: "Browse Routes",
    href: "/routes-for-sale",
    icon: "routes",
    countLabel: (n) => plural(n, "route for sale", "routes for sale"),
  },
  {
    id: "coffee",
    title: "Commercial Coffee",
    blurb: "Add a commercial coffee program to your vending business, with your own branded ordering page.",
    cta: "Explore Coffee",
    href: "/services/coffee",
    icon: "coffee",
  },
  {
    id: "locators",
    title: "Locator Opportunities",
    blurb: "Operators who need locations for their machines. Approved locators find them and get paid.",
    cta: "Become a Locator",
    href: "/services/locators",
    icon: "locators",
    countLabel: (n) => plural(n, "open contract", "open contracts"),
  },
];

export function categoryById(id: CategoryId): MarketplaceCategory {
  const c = MARKETPLACE_CATEGORIES.find((x) => x.id === id);
  if (!c) throw new Error(`unknown marketplace category ${id}`);
  return c;
}

/** What each level of access sees. Kept in step with the real pages. */
export const ACCESS_LEVELS = [
  {
    id: "preview",
    title: "Free preview",
    who: "Everyone",
    items: ["Live listings by category", "General location (city or state)", "Equipment types and photos", "How each program works"],
  },
  {
    id: "account",
    title: "Free account",
    who: "Takes about a minute",
    items: ["Full listing details and prices", "Search and filter every marketplace", "Save opportunities for later", "Buy equipment and leads, and enquire about routes"],
  },
  {
    id: "entitled",
    title: "Purchased or approved",
    who: "Unlocked per transaction",
    items: ["Business and contact details for leads you buy", "Locator contracts once you're approved", "Agreements and documents for your orders"],
  },
] as const;

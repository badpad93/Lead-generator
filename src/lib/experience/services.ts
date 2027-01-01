import type { InterestKey } from "./interests";

/**
 * The public service journeys. Each describes an offering that exists on
 * the platform today, in plain language, and leads to registration with
 * the visitor's intent preserved. No prices, statistics, partners or
 * testimonials here: only what the product does. Pure module.
 */
export interface Service {
  slug: string;
  title: string;
  headline: string;
  summary: string;
  points: string[];
  interests: InterestKey[];
  /** Where a registered customer continues after signing up. */
  next: string;
  /** The button a signed-in customer sees in place of the sign-up buttons (it opens `next`). */
  memberCta: string;
  /** Existing public page with more detail, if any. */
  explore?: { label: string; href: string };
  audience: "operators" | "businesses" | "partners";
}

export const SERVICES: Service[] = [
  {
    slug: "ai-vending",
    title: "AI Vending & Smart Coolers",
    headline: "Smart coolers that sell around the clock.",
    summary: "Grab-and-go smart coolers and AI vending machines for modern locations.",
    points: ["Browse current smart cooler models", "Delivery options at checkout", "Pair with a coffee program"],
    interests: ["purchase_equipment"],
    next: "/smart-coolers",
    memberCta: "See smart coolers",
    explore: { label: "See smart coolers", href: "/smart-coolers" },
    audience: "operators",
  },
  {
    slug: "equipment",
    title: "Vending Equipment",
    headline: "The machines your route needs.",
    summary: "Traditional snack, drink and combo machines, new and pre-owned, from sellers on the marketplace.",
    points: ["Machines from manufacturers and operators", "Sell machines you no longer need", "Finance qualifying purchases"],
    interests: ["purchase_equipment"],
    next: "/machines-for-sale",
    memberCta: "Browse machines for sale",
    explore: { label: "Explore used machines", href: "/vending-trader" },
    audience: "operators",
  },
  {
    slug: "financing",
    title: "Equipment Financing",
    headline: "Get equipment working before you pay for it all.",
    summary: "Apply for equipment financing, including qualifying long-term options, in one short form.",
    points: ["One short pre-qualification form", "SBA application for qualifying applicants", "Financing tied to the machine you choose"],
    interests: ["start_business", "purchase_equipment"],
    next: "/financing",
    memberCta: "Start your financing application",
    explore: { label: "Start a financing application", href: "/financing" },
    audience: "operators",
  },
  {
    slug: "location-services",
    title: "Location Acquisition",
    headline: "Locations found for you.",
    summary: "Tell us where you operate and our locating team works to place your machines.",
    points: ["Pick the markets and machine types", "Work with an experienced locator", "Track progress in your account"],
    interests: ["find_locations"],
    next: "/request-location",
    memberCta: "Request location services",
    explore: { label: "Hire a locator", href: "/locators" },
    audience: "operators",
  },
  {
    slug: "location-marketplace",
    title: "Location Marketplace",
    headline: "Open locations, waiting for an operator.",
    summary: "Businesses and locators post locations that want vending. Operators claim the ones that fit.",
    points: ["New requests across the country", "Filter by state, location type and machine", "Save the ones you want to pursue"],
    interests: ["find_locations", "grow_business"],
    next: "/browse-requests",
    memberCta: "Browse location requests",
    audience: "operators",
  },
  {
    slug: "coffee",
    title: "Commercial Coffee Programs",
    headline: "Add coffee to every location you serve.",
    summary: "Offer a commercial coffee program to your customers, with qualifying brewer opportunities and your own branded storefront.",
    points: ["Order coffee and supplies for your accounts", "Your own branded ordering page for customers", "Proposals and pricing tools"],
    interests: ["offer_coffee"],
    next: "/coffee",
    memberCta: "Go to commercial coffee",
    audience: "operators",
  },
  {
    slug: "workplace-coffee",
    title: "Coffee for Your Workplace",
    headline: "Better coffee at work, handled for you.",
    summary: "Commercial coffee service for your office or business, ordered and reordered from your account.",
    points: ["Apply from your account in minutes", "Sign the supply agreement online", "Order and reorder coffee and supplies"],
    interests: ["workplace_coffee"],
    next: "/dashboard",
    memberCta: "Go to your dashboard",
    audience: "businesses",
  },
  {
    slug: "business-vending",
    title: "Vending for Your Business",
    headline: "Vending machines for your location, at no hassle.",
    summary: "Post what your location needs and connect with vending operators who serve your area.",
    points: ["Describe your location in minutes", "Operators who serve your area respond", "Snacks, drinks, smart coolers and coffee"],
    interests: ["business_vending"],
    next: "/post-request",
    memberCta: "Post your vending request",
    audience: "businesses",
  },
  {
    slug: "locators",
    title: "Opportunities for Locators",
    headline: "Turn your relationships into placements.",
    summary: "Find locations for operators who need them, list placements and get paid through the platform.",
    points: ["See what operators are looking for", "List the locations you secure", "Track submissions and earnings"],
    interests: ["sell_locations"],
    next: "/dashboard",
    memberCta: "Go to your dashboard",
    explore: { label: "Placement Provider program", href: "/placement" },
    audience: "partners",
  },
  {
    slug: "suppliers",
    title: "Supplier Opportunities",
    headline: "Sell your machines to operators nationwide.",
    summary: "Manufacturers and wholesalers can apply to list equipment and fulfill orders through Vending Connector.",
    points: ["Apply as a manufacturer or wholesaler", "Fulfill orders from your portal", "Reach active operators"],
    interests: ["sell_products"],
    next: "/manufacturer/apply",
    memberCta: "Apply as a supplier",
    audience: "partners",
  },
];

export function serviceBySlug(slug: string | null | undefined): Service | undefined {
  return SERVICES.find((s) => s.slug === slug);
}

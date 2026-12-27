/**
 * Customer journeys (Sprint 3): three plain entry points into the
 * existing location and vending workflows. They change no business model:
 * each option links to the page that already does the work, with the same
 * prices, deposits, commissions, agreements, approvals and payouts.
 * Wording is checked against those pages (and the How It Works use cases).
 * Pure module.
 */

export type JourneySlug = "get-locations" | "get-vending" | "become-a-locator";

export interface JourneyOption {
  id: string;
  title: string;
  description: string;
  points: string[];
  cta: { label: string; href: string };
  /** Secondary link shown to signed-out visitors only, below the CTA. */
  guestPreview?: { label: string; href: string };
  /** ServiceIcon key. */
  icon: string;
}

export interface JourneySection {
  id: string;
  title: string;
  items: string[];
  /** Numbered steps instead of a checklist. */
  ordered?: boolean;
}

export interface Journey {
  slug: JourneySlug;
  eyebrow: string;
  title: string;
  /** One line for the navigation menu. */
  navDescription: string;
  lead: string;
  metaTitle: string;
  metaDescription: string;
  optionsTitle: string;
  options: JourneyOption[];
  sections: JourneySection[];
  /** Free-account call to action: signup intent and where to land after. */
  signup: { label: string; intent: string; next: string };
}

const GET_LOCATIONS: Journey = {
  slug: "get-locations",
  eyebrow: "For operators",
  title: "Get Locations",
  navDescription: "Find placements for your machines",
  lead: "Four ways to find placements for your machines, from browsing open locations yourself to having a locator do the prospecting.",
  metaTitle: "Get Vending Locations",
  metaDescription:
    "Find vending machine locations: browse locations for sale, buy location leads, request location assistance or hire a locator on Vending Connector.",
  optionsTitle: "Choose how you want to find locations",
  options: [
    {
      id: "browse",
      title: "Browse available locations",
      description: "Locations, leads and routes listed for sale by other members on the marketplace.",
      points: ["Filter by state and listing type", "See each listing's price before you buy", "Contact details are shared after purchase"],
      cta: { label: "Browse the marketplace", href: "/marketplace" },
      icon: "location-marketplace",
    },
    {
      id: "leads",
      title: "Purchase eligible leads",
      description: "Businesses that want vending post requests. Buying a lead unlocks the location's full details, not a guaranteed placement.",
      points: ["Filter by state, location type and machine", "Save the ones you want to pursue", "Each lead's price is shown before you buy"],
      cta: { label: "See open requests", href: "/browse-requests" },
      guestPreview: { label: "Preview location opportunities", href: "/explore#locations" },
      icon: "lead-generator",
    },
    {
      id: "assistance",
      title: "Request location assistance",
      description: "Tell us what you need and a location specialist will reach out within 24 hours. No payment required to get started.",
      points: ["Share your markets and machines", "A specialist follows up with you"],
      cta: { label: "Request assistance", href: "/request-location" },
      icon: "location-services",
    },
    {
      id: "locator",
      title: "Hire a locator",
      description: "Pick a locator, or any available specialist, to secure placements in the markets you choose.",
      points: ["The price is shown before you check out", "A locator reaches out within 24 hours", "Track progress in your account"],
      cta: { label: "Hire a locator", href: "/locators" },
      icon: "locators",
    },
  ],
  sections: [
    {
      id: "good-to-know",
      title: "Good to know",
      items: [
        "Browsing the marketplace and open requests is included with your free account.",
        "Hiring a locator pays for dedicated outreach, not a guaranteed placement.",
        "Machine types, commission and installation are agreed directly with each location.",
      ],
    },
  ],
  signup: { label: "Create Your Free Account", intent: "location-marketplace", next: "/browse-requests" },
};

const GET_VENDING: Journey = {
  slug: "get-vending",
  eyebrow: "For businesses",
  title: "Get Vending",
  navDescription: "Vending or coffee for your workplace",
  lead: "Vending machines or commercial coffee for your office, gym, apartment building, school or business.",
  metaTitle: "Get Vending Machines or Coffee Service for Your Business",
  metaDescription:
    "Request vending machines or commercial coffee for your workplace, explore smart coolers, or find a vending operator who serves your area on Vending Connector.",
  optionsTitle: "Choose what your location needs",
  options: [
    {
      id: "request",
      title: "Request vending services",
      description: "Submit your workplace information: your location, foot traffic and the machines you want.",
      points: ["Our team reviews your request", "Once approved, operators in your area are notified", "Operators who serve your area respond"],
      cta: { label: "Post a request", href: "/post-request" },
      icon: "business-vending",
    },
    {
      id: "coffee",
      title: "Request commercial coffee",
      description: "Commercial coffee for your office or business, ordered and reordered from your account.",
      points: ["Applications are approved automatically", "Sign the supply agreement online", "Order coffee and supplies"],
      cta: { label: "Apply for coffee service", href: "/coffee/apply" },
      icon: "workplace-coffee",
    },
    {
      id: "equipment",
      title: "Explore available equipment",
      description: "Prefer to own the machine? Browse smart coolers and AI vending machines.",
      points: ["Current smart cooler models", "Delivery options at checkout"],
      cta: { label: "See smart coolers", href: "/smart-coolers" },
      icon: "ai-vending",
    },
    {
      id: "operators",
      title: "Find an operator yourself",
      description: "Browse the operator directory and reach out to vending operators who serve your area.",
      points: ["See operator profiles", "Contact them directly or through our team"],
      cta: { label: "Browse operators", href: "/browse-operators" },
      icon: "location-services",
    },
  ],
  sections: [
    {
      id: "good-to-know",
      title: "Good to know",
      items: [
        "Commission, if any, is agreed directly between you and the operator.",
        "If your vending operator runs a Vending Connector coffee program, they can invite you to order from their branded page instead.",
      ],
    },
  ],
  signup: { label: "Create Your Free Account", intent: "business-vending", next: "/post-request" },
};

const BECOME_A_LOCATOR: Journey = {
  slug: "become-a-locator",
  eyebrow: "For locators",
  title: "Become a Locator",
  navDescription: "Find locations and get paid",
  lead: "Earn per-location fees by finding and securing vending locations for operators. Set your territory and work at your own pace.",
  metaTitle: "Become a Vending Locator",
  metaDescription:
    "Find vending locations for operators and get paid. See how the Vending Connector locator program works, what you need to apply and how approval works.",
  optionsTitle: "What you can do as a locator",
  options: [
    {
      id: "contracts",
      title: "Fill operator contracts",
      description: "Operators post the locations they need by market and machine type. Approved locators see open contracts in their territory and submit candidate locations.",
      points: ["Contracts matched to your territory", "Get paid when the operator accepts a location"],
      cta: { label: "Apply to the program", href: "/placement" },
      icon: "locators",
    },
    {
      id: "marketplace",
      title: "List locations for sale",
      description: "List the locations you secure on the marketplace for operators to buy.",
      points: ["Set your own price", "Operators browse listings by state"],
      cta: { label: "See the marketplace", href: "/marketplace" },
      icon: "location-marketplace",
    },
  ],
  sections: [
    {
      id: "how",
      title: "How the program works",
      ordered: true,
      items: [
        "Create a free account and complete your profile, territory and industries.",
        "Our team verifies your details and you sign the Placement Provider Agreement.",
        "Browse open operator contracts in your territory and submit candidate locations. You can also list locations on the marketplace.",
        "Get paid when the operator accepts a location, by ACH, Zelle, Venmo or check.",
      ],
    },
    {
      id: "requirements",
      title: "What you'll need to apply",
      items: [
        "Your business or full name and a short bio",
        "The territories you cover and the industries you know",
        "A W-9 and a driver's license",
        "Where to send your payouts",
        "The Placement Provider Agreement, signed online",
      ],
    },
    {
      id: "approval",
      title: "Onboarding and approval",
      items: [
        "A guided onboarding walks you through each step from your account.",
        "Accounts start pending approval while our team reviews your details.",
        "Typical turnaround is one business day, and we email you when you're approved.",
      ],
    },
  ],
  signup: { label: "Create Your Free Account", intent: "locators", next: "/placement" },
};

export const JOURNEYS: Record<JourneySlug, Journey> = {
  "get-locations": GET_LOCATIONS,
  "get-vending": GET_VENDING,
  "become-a-locator": BECOME_A_LOCATOR,
};

export const JOURNEY_LIST: Journey[] = [GET_LOCATIONS, GET_VENDING, BECOME_A_LOCATOR];

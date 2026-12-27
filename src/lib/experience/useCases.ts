import type { Service } from "./services";
import { TEN_TEN_TEN } from "./offers";

/**
 * The public How It Works reference: every way to use Vending Connector,
 * with the steps as the product runs them today and the points where the
 * team reviews or approves something. Each statement was checked against
 * the page or API that implements it. No prices, quotas or statistics:
 * where something costs money the page says so and shows the price before
 * anyone pays. Pure module.
 */

export type Audience = Service["audience"];

export interface UseCase {
  /** Anchor id on /how-it-works; also the service slug where one exists. */
  id: string;
  audience: Audience;
  title: string;
  /** Label for the jump links at the top of the page. */
  short: string;
  /** Who this is for, in a few words. */
  who: string;
  description: string;
  steps: string[];
  /** Reviews, approvals, costs and other things worth knowing up front. */
  notes: string[];
  /** Where the work happens. Public pages are linked directly; others go through signup and back. */
  start: { label: string; href: string; public: boolean };
  /** Public service page with more detail, if any. */
  service?: string;
  featured?: boolean;
}

export const AUDIENCES: Array<{ id: Audience; title: string; lead: string; hub: { label: string; href: string } }> = [
  { id: "operators", title: "Run a vending business", lead: "Equipment, money, locations and new revenue, in one account.", hub: { label: "Get Locations", href: "/get-locations" } },
  { id: "businesses", title: "Bring vending to your business", lead: "Vending machines and coffee for your location or workplace.", hub: { label: "Get Vending", href: "/get-vending" } },
  { id: "partners", title: "Partner with Vending Connector", lead: "Earn by finding locations or supplying equipment.", hub: { label: "Become a Locator", href: "/become-a-locator" } },
];

export const GETTING_STARTED = [
  { title: "Create your free account", body: "Your name, contact details and a password." },
  { title: "Tell us what you need", body: "Pick what brings you here. You can choose more than one." },
  { title: "Get a home built around it", body: "See only what's relevant to you, with the next step always clear." },
];

/**
 * Coffee applications are approved on submission (src/app/api/coffee/apply)
 * and the supply agreement is a separate online signing step. Keep this copy
 * in step with that logic: it must never imply a manual application review.
 */
const COFFEE_APPLICATION_NOTE = "Applications are approved automatically when you submit them. There's no waiting on a manual review.";
const COFFEE_AGREEMENT_NOTE = "The supply agreement is signed online, then countersigned.";

const OPERATORS: UseCase[] = [
  {
    id: "ten-ten-ten",
    short: "10/10/10 program",
    audience: "operators",
    featured: true,
    title: "Start a vending business with the 10/10/10 program",
    who: "New operators ready to build a full route",
    description: "Ten vending machines, ten qualified locations and ten-year SBA financing, planned with our team and run through one platform.",
    steps: [
      "Start the SBA application in one short form. There's no credit check to apply.",
      "If you pre-qualify, we email you our lending partner's SBA application. Complete it and upload it from one page.",
      "Plan your ten machines and ten locations with our team.",
    ],
    notes: [`${TEN_TEN_TEN.terms.join(". ")}.`, TEN_TEN_TEN.disclaimer, "No account needed to apply. If you don't have one, we create a free account so you can track your application."],
    start: { label: TEN_TEN_TEN.applyLabel, href: TEN_TEN_TEN.applyHref, public: true },
    service: "financing",
  },
  {
    id: "financing",
    short: "Equipment financing",
    audience: "operators",
    title: "Finance equipment",
    who: "Operators buying machines",
    description: "Apply for equipment financing without leaving the platform, with an SBA path for larger loans and a fast-decision option.",
    steps: [
      "Pick your path on the financing page: SBA pre-qualification for larger equipment loans, or Hearth for a fast decision.",
      "Pre-qualified SBA applicants get the full application by email, then complete and upload it from one page.",
      "Track your application from your account.",
    ],
    notes: ["Financing is subject to lender approval.", "No account needed to start an application."],
    start: { label: "Start a financing application", href: "/financing", public: true },
    service: "financing",
  },
  {
    id: "ai-vending",
    short: "Smart coolers",
    audience: "operators",
    title: "Buy smart coolers and AI vending machines",
    who: "Operators adding modern, grab-and-go equipment",
    description: "Compare the current smart cooler and AI vending models and buy online.",
    steps: [
      "Compare the current models and what comes with each.",
      "Check out online and choose a delivery option.",
      "Prefer to spread the cost? Apply for financing first.",
    ],
    notes: ["Prices are shown on each model before checkout."],
    start: { label: "See smart coolers", href: "/smart-coolers", public: true },
    service: "ai-vending",
  },
  {
    id: "equipment",
    short: "Buy or sell machines",
    audience: "operators",
    title: "Buy or sell vending machines",
    who: "Operators buying traditional machines or selling ones they no longer need",
    description: "Snack, drink and combo machines, new and pre-owned, listed by manufacturers and operators.",
    steps: [
      "Browse Machines for Sale and open any listing for photos, specs and what's included.",
      "Buy Now, or contact our team to verify condition, arrange an inspection and agree terms.",
      "Selling? Post your machine with photos and details.",
    ],
    notes: ["Machines you post are reviewed by our team before they go live."],
    start: { label: "Browse machines for sale", href: "/machines-for-sale", public: false },
    service: "equipment",
  },
  {
    id: "routes",
    short: "Buy or sell a route",
    audience: "operators",
    title: "Buy or sell a vending route",
    who: "Operators expanding by acquisition, or ready to sell",
    description: "Established routes and vending businesses listed for sale alongside open locations.",
    steps: [
      "Browse routes for sale by state, and open any listing for its machines, stops, asking price and revenue.",
      "Contact our team to verify the financials, review the details and negotiate terms with the seller.",
      "Selling? List your route or business for interested buyers.",
    ],
    notes: ["Route listings are reviewed by our team before they're visible to buyers."],
    start: { label: "Browse routes for sale", href: "/routes-for-sale", public: false },
  },
  {
    id: "location-services",
    short: "Hire a locator",
    audience: "operators",
    title: "Have locations found for you",
    who: "Operators who want placements without doing the prospecting",
    description: "Hire one of our locators to secure placements for your machines in the markets you choose.",
    steps: [
      "Pick a locator, or any available specialist.",
      "Tell us your markets, location types and machines, then check out.",
      "A locator reaches out within 24 hours and gets to work. Track progress in your account.",
    ],
    notes: ["You're paying for dedicated outreach, not a guaranteed placement. The price is shown before you check out."],
    start: { label: "Hire a locator", href: "/locators", public: true },
    service: "location-services",
  },
  {
    id: "location-marketplace",
    short: "Open locations",
    audience: "operators",
    title: "Find open locations",
    who: "Operators prospecting for their next placement",
    description: "Businesses and locators post locations that want vending. You pick the ones that fit your route.",
    steps: [
      "Browse open location requests and filter by state, location type and machine.",
      "Save the ones you like and get notified about new matches.",
      "Purchase a lead to unlock the location's full details, or contact our team to get connected.",
      "Agree machine types, commission and installation directly with the location.",
    ],
    notes: ["Browsing is included with your free account. Each lead's price is shown before you buy."],
    start: { label: "Browse open locations", href: "/browse-requests", public: false },
    service: "location-marketplace",
  },
  {
    id: "coffee",
    short: "Coffee program",
    audience: "operators",
    title: "Offer coffee to your customers",
    who: "Operators adding a commercial coffee program to their accounts",
    description: "Supply your locations with commercial coffee, with brewer opportunities and your own branded ordering page.",
    steps: [
      "Submit the coffee program application from your account.",
      "Complete the Equipment Loan & Beverage Supply Agreement online when you're prompted.",
      "Access your coffee services: order coffee and supplies, and use the pricing calculator and proposals to win accounts.",
      "Set up your branded storefront and invite your customers to order from it.",
    ],
    notes: [COFFEE_APPLICATION_NOTE, COFFEE_AGREEMENT_NOTE],
    start: { label: "Apply for coffee services", href: "/coffee/apply", public: false },
    service: "coffee",
  },
  {
    id: "website",
    short: "Website",
    audience: "operators",
    title: "Get a website for your vending business",
    who: "Operators who want a professional online presence",
    description: "A website designed for vending operators, built by our team from a short guided intake.",
    steps: [
      "Complete the guided intake: logo, colors, services, service area and your story. It takes about ten minutes.",
      "Our team designs and builds your site.",
      "Your site goes live so locations, brokers and partners can find you.",
    ],
    notes: [],
    start: { label: "Start my website", href: "/website-services", public: false },
  },
  {
    id: "lead-generator",
    short: "Lead Generator",
    audience: "operators",
    title: "Build call lists of businesses to pitch",
    who: "Operators and locators who do their own outreach",
    description: "The Lead Generator builds outbound call lists from Google Places and sends the results to Google Sheets.",
    steps: [
      "Open the Lead Generator from your account's Resources menu.",
      "Choose a city, radius and industry.",
      "Get a ready-to-call list in Google Sheets.",
    ],
    notes: ["A paid add-on for operators, shown with its price before you subscribe. Included for approved placement partners."],
    start: { label: "Open the Lead Generator", href: "/tools/lead-generator", public: false },
  },
];

const BUSINESSES: UseCase[] = [
  {
    id: "business-vending",
    short: "Vending for your location",
    audience: "businesses",
    title: "Get vending machines for your location",
    who: "Offices, gyms, apartments, schools and other businesses",
    description: "Tell operators what your location needs and let the ones who serve your area come to you.",
    steps: [
      "Post a request describing your location, foot traffic and the machines you want.",
      "Our team reviews it. Once approved, operators in your area are notified.",
      "Operators who serve your area respond to your request.",
      "Prefer to reach out yourself? Browse the operator directory.",
    ],
    notes: ["Commission, if any, is agreed directly between you and the operator."],
    start: { label: "Post a request", href: "/post-request", public: false },
    service: "business-vending",
  },
  {
    id: "workplace-coffee",
    short: "Workplace coffee",
    audience: "businesses",
    title: "Get coffee service for your workplace",
    who: "Offices and businesses that want commercial coffee",
    description: "Commercial coffee for your office or business, ordered and reordered from your account.",
    steps: [
      "Submit the coffee service application from your account.",
      "Complete the supply agreement online when you're prompted.",
      "Access your coffee services: order coffee and supplies, and reorder in a click.",
    ],
    notes: [
      COFFEE_APPLICATION_NOTE,
      "If your vending operator runs a Vending Connector coffee program, they can invite you to order from their branded page instead.",
    ],
    start: { label: "Get started with coffee", href: "/coffee/apply", public: false },
    service: "workplace-coffee",
  },
];

const PARTNERS: UseCase[] = [
  {
    id: "locators",
    short: "Become a locator",
    audience: "partners",
    title: "Find locations and get paid",
    who: "Locators and placement providers",
    description: "Earn per-location fees by finding and securing vending locations for operators. Set your territory and work at your own pace.",
    steps: [
      "Create an account as a locator and complete your profile, territory and industries.",
      "Our team verifies your details and you sign the Placement Provider Agreement.",
      "Browse open operator contracts in your territory and submit candidate locations. You can also list locations on the marketplace.",
      "Get paid when the operator accepts a location, by ACH, Zelle, Venmo or check.",
    ],
    notes: ["Locator accounts start pending approval; typical turnaround is one business day."],
    start: { label: "Become a locator", href: "/placement", public: false },
    service: "locators",
  },
  {
    id: "suppliers",
    short: "Sell equipment",
    audience: "partners",
    title: "Sell equipment as a manufacturer or wholesaler",
    who: "Manufacturers and wholesalers",
    description: "List your equipment for operators across the country and fulfill orders from your supplier portal.",
    steps: [
      "Apply with your company details, shipping origins, warranty and support, and how you'll keep inventory up to date.",
      "Our team reviews your application.",
      "Once approved, receive and fulfill orders from your supplier portal.",
    ],
    notes: ["Supplier applications are reviewed by our team before you can sell."],
    start: { label: "Apply to sell equipment", href: "/manufacturer/apply", public: false },
    service: "suppliers",
  },
];

export const USE_CASES: UseCase[] = [...OPERATORS, ...BUSINESSES, ...PARTNERS];

export function casesForAudience(audience: Audience): UseCase[] {
  return USE_CASES.filter((u) => u.audience === audience);
}

export const HOW_IT_WORKS_FAQ = [
  {
    q: "Do I need an account to look around?",
    a: "No. This page, the service pages and the financing application are open to everyone. You'll need a free account to browse listings, post a request, buy or sell, and track anything.",
  },
  {
    q: "Is the account free?",
    a: "Yes. Creating an account is free and needs no credit card. Some services cost money, such as location leads, locator services and equipment; the price is always shown before you pay.",
  },
  {
    q: "Can I use more than one part of Vending Connector?",
    a: "Yes. One account covers everything. Pick as many interests as you like when you sign up.",
  },
  {
    q: "What does our team review?",
    a: "Location requests, machine and route listings, locator accounts and supplier applications are reviewed before they go live. Coffee program applications are approved automatically when you submit them; you then complete the supply agreement online.",
  },
  {
    q: "Is financing guaranteed?",
    a: "No. Financing is provided through our lending partner and is subject to lender approval. There's no credit check to apply.",
  },
  {
    q: "What types of vending machines are supported?",
    a: "All types: snack, drink, combo, healthy, coffee, frozen, fresh food, smart coolers and AI vending machines, and specialty machines.",
  },
];

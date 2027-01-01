import { safeRedirectPath } from "@/lib/safeRedirect";
import { isAuthFlowPath, signupHref } from "./returnPath";
import { CAMPAIGN_PARAMS } from "@/lib/attribution";

/**
 * Contextual registration (Sprint 3).
 *
 * A signed-out visitor who opens a marketplace page that needs an account
 * sees what they unlock by registering, written for what they were trying
 * to do, instead of a bare login form. The proxy sends those paths to
 * /join?next=<original path and query>; every other protected page keeps
 * the plain /login bounce. Copy describes what each page actually offers.
 * Pure module (used by the proxy and the page).
 */

export interface JoinContext {
  id: string;
  headline: string;
  lead: string;
  benefits: string[];
  /** Service slug passed to signup as the intent (preselects interests). */
  intent: string | null;
  /** How It Works anchor for "See how it works". */
  useCase: string;
}

interface Entry extends JoinContext {
  prefixes: string[];
}

const CONTEXTS: Entry[] = [
  {
    id: "locations",
    prefixes: ["/browse-requests", "/requests", "/saved-requests", "/your-leads", "/marketplace"],
    headline: "Find Your Next Vending Location",
    lead: "Create a free account to see location opportunities in full and grow your route.",
    benefits: ["Explore available opportunities", "Save locations", "Request location assistance", "Manage your expansion"],
    intent: "location-marketplace",
    useCase: "location-marketplace",
  },
  // S4-02A Vending Trader. Selling comes first: its path is the more specific.
  {
    id: "trader-sell",
    prefixes: ["/vending-trader/sell"],
    headline: "Sell Your Vending Machine",
    lead: "Create a free account to list your pre-owned vending equipment.",
    benefits: ["Submit your machine's details and photos", "Our team reviews every listing before it's published", "Follow your listing from your account"],
    intent: null,
    useCase: "equipment",
  },
  {
    id: "trader",
    prefixes: ["/vending-trader"],
    headline: "Explore Used Vending Machines",
    lead: "Create a free account to see pre-owned machines in full and ask about the ones you like.",
    benefits: ["See prices, photos and details", "Search by category, price and state", "Ask about a machine"],
    intent: "equipment",
    useCase: "equipment",
  },
  {
    id: "equipment",
    prefixes: ["/machines-for-sale", "/post-machine"],
    headline: "Explore Equipment for Your Business",
    lead: "Create a free account to see machine details and buying options.",
    benefits: ["Compare equipment", "Access available purchasing information", "Explore financing", "Manage your orders"],
    intent: "equipment",
    useCase: "equipment",
  },
  {
    id: "financing",
    prefixes: ["/financing"],
    headline: "Explore Financing for Your Equipment",
    lead: "Create a free account to explore financing options and begin your application.",
    benefits: ["Start your financing application", "Pick up where you left off", "Keep your machine and quote details together"],
    intent: "financing",
    useCase: "financing",
  },
  {
    id: "location-services",
    prefixes: ["/request-location"],
    headline: "Get Help Finding Vending Locations",
    lead: "Create a free account to request help finding locations for your machines.",
    benefits: ["Tell us where you want to place machines", "A location specialist follows up", "Track your request from your account"],
    intent: "location-services",
    useCase: "location-services",
  },
  {
    id: "routes",
    prefixes: ["/routes-for-sale", "/post-route"],
    headline: "Find an Established Vending Route",
    lead: "Create a free account to see route details and talk to our team about buying.",
    benefits: ["See full route details and pricing", "Talk to our team about a route", "List a route of your own"],
    intent: null,
    useCase: "routes",
  },
  {
    id: "operators",
    prefixes: ["/browse-operators", "/operators"],
    headline: "Find a Vending Operator Near You",
    lead: "Create a free account to browse operators and request vending for your location.",
    benefits: ["Browse operators by area", "See operator profiles", "Request vending for your location"],
    intent: "business-vending",
    useCase: "business-vending",
  },
  {
    id: "business",
    prefixes: ["/post-request"],
    headline: "Get Vending at Your Location",
    lead: "Create a free account to tell us about your location.",
    benefits: ["Describe your location and what you need", "Our team reviews your request", "Operators in your area are notified once it's approved"],
    intent: "business-vending",
    useCase: "business-vending",
  },
  {
    id: "coffee",
    prefixes: ["/coffee"],
    headline: "Add Commercial Coffee to Your Business",
    lead: "Create a free account to start your coffee program.",
    benefits: ["Submit your coffee program application", "Complete the supply agreement online", "Access your coffee services"],
    intent: "coffee",
    useCase: "coffee",
  },
  {
    id: "locator",
    prefixes: ["/placement"],
    headline: "Earn by Finding Vending Locations",
    lead: "Create a free account to apply to the locator program.",
    benefits: ["See open locator opportunities", "Submit locations for operators", "Track your submissions and earnings"],
    intent: "locators",
    useCase: "locators",
  },
  {
    id: "website",
    prefixes: ["/website-services", "/website-builder"],
    headline: "Get a Website for Your Vending Business",
    lead: "Create a free account to start your website request.",
    benefits: ["Tell us about your business in a guided intake", "Our team builds your site"],
    intent: null,
    useCase: "website",
  },
];

export const GENERIC_JOIN_CONTEXT: JoinContext = {
  id: "generic",
  headline: "Create Your Free Account to Continue",
  lead: "One free account for equipment, financing, locations and coffee.",
  benefits: ["Takes about a minute", "Pick up right where you left off"],
  intent: null,
  useCase: "",
};

function matches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function entryFor(pathname: string): Entry | undefined {
  return CONTEXTS.find((c) => c.prefixes.some((p) => matches(pathname, p)));
}

/** True when a signed-out visit to this protected path gets the contextual page. */
export function usesJoinPage(pathname: string): boolean {
  return Boolean(entryFor(pathname));
}

/** The context for a destination (path, optionally with a query). */
export function joinContextFor(next: string | null | undefined): JoinContext {
  const pathname = (next ?? "").split(/[?#]/)[0];
  const e = entryFor(pathname);
  if (!e) return GENERIC_JOIN_CONTEXT;
  const { prefixes: _p, ...ctx } = e;
  return ctx;
}

/** The safe same-origin destination (never a sign-in screen), or null. */
export function joinNext(raw: string | null | undefined): string | null {
  const path = raw ? safeRedirectPath(raw, "") || null : null;
  return path && !isAuthFlowPath(path) ? path : null;
}

/** Signup keeps the destination, the intent and any sales-rep credit. */
export function joinSignupHref(ctx: JoinContext, next: string | null, rep?: string | null): string {
  const href = signupHref(ctx.intent, next);
  const r = rep?.trim().slice(0, 100);
  if (!r) return href;
  return `${href}${href.includes("?") ? "&" : "?"}rep=${encodeURIComponent(r)}`;
}

/**
 * S4-01B: where the sign-in gate sends a signed-out visitor: the signup
 * wizard worded for the destination, with any ?rep= credit and the campaign
 * tags (UTM, gclid) kept on top so first-touch attribution still sees them.
 */
export function signupBounceHref(destination: string, params: URLSearchParams): string {
  const next = joinNext(destination);
  const url = new URL(joinSignupHref(joinContextFor(next), next, params.get("rep")), "http://x");
  for (const k of CAMPAIGN_PARAMS) {
    const v = params.get(k);
    if (v) url.searchParams.set(k, v);
  }
  return url.pathname + url.search;
}

export function joinLoginHref(next: string | null): string {
  return next ? `/login?redirect=${encodeURIComponent(next)}` : "/login";
}

/**
 * S4-01B: words for the "Let's Get Started" wizard, chosen by what the
 * visitor was trying to do (the destination first, else the service they
 * came from). Copy only: it never decides access. No guarantees, prices or
 * statistics. Pure module, safe for client components.
 */
import { joinContextFor } from "./joinContexts";
import type { SignupIntent } from "./returnPath";

export type WizardTopic =
  | "machines" | "trader" | "selling" | "financing" | "locations" | "business" | "routes" | "locator" | "coffee" | "website" | "general";

export interface WizardCopy {
  topic: WizardTopic;
  /** Step 1 subtitle. */
  lead: string;
  /** Step 3 line, under "You're All Set!". */
  done: string;
  /** Short name of where they are headed, for the verification screen. */
  destination: string;
}

const COPY: Record<WizardTopic, Omit<WizardCopy, "topic">> = {
  machines: {
    lead: "Create your free account to browse vending machines, compare equipment and explore purchasing options.",
    done: "Let's find your next vending machine.",
    destination: "the equipment you were viewing",
  },
  trader: {
    lead: "Create your free account to browse pre-owned vending machines and ask about the ones you like.",
    done: "Let's find your next machine on Vending Trader.",
    destination: "Vending Trader",
  },
  selling: {
    lead: "Create your free account to list your used vending machine for sale.",
    done: "Let's get your machine listed.",
    destination: "your machine listing",
  },
  financing: {
    lead: "Create your free account to explore financing options and begin your application.",
    done: "Let's continue your financing application.",
    destination: "your financing application",
  },
  locations: {
    lead: "Create your free account to explore vending opportunities and find your next location.",
    done: "Let's explore available locations.",
    destination: "vending locations",
  },
  business: {
    lead: "Create your free account to request vending services for your business.",
    done: "Let's find the right vending solution for your business.",
    destination: "your vending request",
  },
  routes: {
    lead: "Create your free account to explore available vending routes and business opportunities.",
    done: "Let's continue exploring routes.",
    destination: "vending routes",
  },
  locator: {
    lead: "Create your free account to get started as a Vending Connector locator.",
    done: "Let's get you started as a locator.",
    destination: "the locator program",
  },
  coffee: {
    lead: "Create your free account to explore coffee solutions and manage your orders.",
    done: "Let's explore your coffee options.",
    destination: "coffee solutions",
  },
  website: {
    lead: "Create your free account to get started with website services for your business.",
    done: "Let's get started on your website.",
    destination: "website services",
  },
  general: {
    lead: "Create your free Vending Connector account to explore equipment, financing, vending locations and more.",
    done: "Let's get you started.",
    destination: "your account",
  },
};

/** Destination context (joinContexts id) → topic. */
const BY_CONTEXT: Record<string, WizardTopic> = {
  equipment: "machines",
  trader: "trader",
  "trader-sell": "selling",
  financing: "financing",
  locations: "locations",
  "location-services": "locations",
  routes: "routes",
  operators: "business",
  business: "business",
  coffee: "coffee",
  locator: "locator",
  website: "website",
};

/** Service slug (the ?intent= a page links with) → topic. */
const BY_INTENT: Record<string, WizardTopic> = {
  "ai-vending": "machines",
  equipment: "machines",
  financing: "financing",
  "location-services": "locations",
  "location-marketplace": "locations",
  coffee: "coffee",
  "workplace-coffee": "coffee",
  "business-vending": "business",
  locators: "locator",
};

export function wizardTopic(intent: SignupIntent): WizardTopic {
  const byPath = intent.next ? BY_CONTEXT[joinContextFor(intent.next).id] : undefined;
  return byPath ?? (intent.intent ? BY_INTENT[intent.intent] : undefined) ?? "general";
}

export function wizardCopy(intent: SignupIntent): WizardCopy {
  const topic = wizardTopic(intent);
  return { topic, ...COPY[topic] };
}

/** Benefits to list on step 1: the destination's own, when there is one. */
export function wizardBenefits(intent: SignupIntent): string[] {
  if (!intent.next) return [];
  const ctx = joinContextFor(intent.next);
  return ctx.id === "generic" ? [] : ctx.benefits;
}

/**
 * The page part of a destination, for CRM notes. Query strings are dropped:
 * they can carry quote, plan or listing references that do not belong in
 * general CRM attribution.
 */
export function destinationPathname(next: string | null): string | null {
  if (!next) return null;
  const pathname = next.split(/[?#]/)[0];
  return pathname.startsWith("/") ? pathname.slice(0, 120) : null;
}

/** "Financing (/financing)" style note for the CRM lead, or null. */
export function signupIntentNote(intent: SignupIntent): string | null {
  const topic = wizardTopic(intent);
  const path = destinationPathname(intent.next);
  if (topic === "general" && !path) return null;
  const label = topic === "general" ? "General" : `${topic[0].toUpperCase()}${topic.slice(1)}`;
  return path ? `${label} (${path})` : label;
}

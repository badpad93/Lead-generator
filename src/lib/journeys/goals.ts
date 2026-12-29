/**
 * S4-01C customer goals: what a customer wants to accomplish on Vending
 * Connector. Goals personalize guidance only. They never grant a role,
 * approval, capability or entitlement: those come from server-verified
 * records (see src/lib/capabilities). Pure module, safe for client bundles.
 */
import { sanitizeInterests, type InterestKey } from "@/lib/experience/interests";

export const GOAL_KEYS = [
  "start_business",
  "grow_business",
  "get_vending_services",
  "purchase_equipment",
  "obtain_financing",
  "sell_equipment",
  "become_locator",
  "become_supplier",
  "coffee_services",
  "explore_platform",
] as const;
export type GoalKey = (typeof GOAL_KEYS)[number];

export type GoalIcon = "rocket" | "trending" | "building" | "package" | "dollar" | "tag" | "map-pin" | "factory" | "coffee" | "compass";

export interface GoalDefinition {
  key: GoalKey;
  /** Short name used in headings, chips and the CRM. */
  name: string;
  /** The customer's own words, shown on the selection card. */
  statement: string;
  description: string;
  icon: GoalIcon;
}

/** Approved copy (S4-01C brief §5). */
export const GOALS: Record<GoalKey, GoalDefinition> = {
  start_business: {
    key: "start_business", name: "Start a Vending Business", icon: "rocket",
    statement: "I want to start my own vending business.",
    description: "Explore equipment, financing and locations to help launch your first vending operation.",
  },
  grow_business: {
    key: "grow_business", name: "Grow an Existing Vending Business", icon: "trending",
    statement: "I want to grow my vending business.",
    description: "Find new locations, expand your equipment and explore acquisition opportunities.",
  },
  get_vending_services: {
    key: "get_vending_services", name: "Get Vending Services", icon: "building",
    statement: "I want vending machines at my business.",
    description: "Connect with vending solutions for your employees, customers or guests.",
  },
  purchase_equipment: {
    key: "purchase_equipment", name: "Purchase Equipment", icon: "package",
    statement: "I want to purchase vending equipment.",
    description: "Explore vending machines, smart coolers and other equipment options.",
  },
  obtain_financing: {
    key: "obtain_financing", name: "Obtain Financing", icon: "dollar",
    statement: "I need financing.",
    description: "Explore available financing options and begin your application.",
  },
  sell_equipment: {
    key: "sell_equipment", name: "Sell Equipment or a Route", icon: "tag",
    statement: "I want to sell a machine or vending route.",
    description: "Prepare your listing and connect with potential buyers.",
  },
  become_locator: {
    key: "become_locator", name: "Become a Locator", icon: "map-pin",
    statement: "I want to become a vending locator.",
    description: "Learn how to help operators find new vending locations.",
  },
  become_supplier: {
    key: "become_supplier", name: "Become a Supplier or Distributor", icon: "factory",
    statement: "I'm a supplier or distributor.",
    description: "Explore opportunities to offer products and services through Vending Connector.",
  },
  coffee_services: {
    key: "coffee_services", name: "Explore Coffee Services", icon: "coffee",
    statement: "I'm interested in coffee services.",
    description: "Explore coffee equipment, products and workplace coffee solutions.",
  },
  explore_platform: {
    key: "explore_platform", name: "Explore the Platform", icon: "compass",
    statement: "I'm just exploring.",
    description: "Discover everything Vending Connector has to offer.",
  },
};

export function isGoal(v: unknown): v is GoalKey {
  return typeof v === "string" && (GOAL_KEYS as readonly string[]).includes(v);
}

/** Known goals in the given order, de-duplicated. Unknown values are dropped. */
export function sanitizeGoals(raw: unknown): GoalKey[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: GoalKey[] = [];
  for (const v of list) if (isGoal(v) && !out.includes(v)) out.push(v);
  return out;
}

/**
 * Sprint 2 interests (asked on /welcome before S4-01C) and the goal each
 * one expressed. A customer who answered before keeps those answers.
 */
export const LEGACY_INTEREST_GOALS: Record<InterestKey, GoalKey> = {
  start_business: "start_business",
  grow_business: "grow_business",
  purchase_equipment: "purchase_equipment",
  find_locations: "grow_business",
  sell_locations: "become_locator",
  offer_coffee: "coffee_services",
  workplace_coffee: "coffee_services",
  business_vending: "get_vending_services",
  sell_products: "become_supplier",
};

export function goalsFromInterests(raw: unknown): GoalKey[] {
  return sanitizeGoals(sanitizeInterests(raw).map((i) => LEGACY_INTEREST_GOALS[i]));
}

export function goalNames(goals: GoalKey[]): string[] {
  return goals.map((g) => GOALS[g].name);
}

/**
 * What brings a customer to Vending Connector. Interests personalize the
 * experience (navigation emphasis, recommendations, CRM context). They
 * NEVER grant access, approval, financial permission or a paid
 * entitlement: those come only from server-side capability checks.
 * Pure module, safe for client components.
 */
export const INTEREST_KEYS = [
  "start_business",
  "grow_business",
  "purchase_equipment",
  "find_locations",
  "sell_locations",
  "offer_coffee",
  "workplace_coffee",
  "business_vending",
  "sell_products",
] as const;
export type InterestKey = (typeof INTEREST_KEYS)[number];

export const INTERESTS: Record<InterestKey, { label: string; description: string }> = {
  start_business: { label: "Start a vending business", description: "Equipment, financing and your first locations, one step at a time." },
  grow_business: { label: "Grow my existing vending business", description: "More locations, more machines and new revenue lines." },
  purchase_equipment: { label: "Purchase vending equipment", description: "AI smart coolers and traditional machines." },
  find_locations: { label: "Find vending locations", description: "Open location requests and placement help." },
  sell_locations: { label: "Sell or locate vending locations", description: "Find placements and connect them with operators." },
  offer_coffee: { label: "Offer coffee services to my customers", description: "Add a commercial coffee program to your business." },
  workplace_coffee: { label: "Get coffee service for my workplace", description: "Coffee for your office or business." },
  business_vending: { label: "Get vending machines for my business", description: "Connect with an operator for your location." },
  sell_products: { label: "Sell equipment or products", description: "Supply machines to operators as a manufacturer or wholesaler." },
};

export function isInterest(v: unknown): v is InterestKey {
  return typeof v === "string" && (INTEREST_KEYS as readonly string[]).includes(v);
}

/** Valid, de-duplicated interests in canonical order. */
export function sanitizeInterests(raw: unknown): InterestKey[] {
  const list = Array.isArray(raw) ? raw : [];
  return INTEREST_KEYS.filter((k) => list.includes(k));
}

const OPERATOR_INTERESTS: InterestKey[] = ["start_business", "grow_business", "purchase_equipment", "find_locations", "offer_coffee"];
const BUSINESS_INTERESTS: InterestKey[] = ["workplace_coffee", "business_vending"];

/**
 * The self-service account type that best fits a new account's interests,
 * or null to keep the current one. Only self-service roles are ever
 * suggested; the server still applies its own role-change allowlist, and a
 * locator account always starts pending approval.
 */
export function primaryRoleForInterests(interests: InterestKey[]): "operator" | "locator" | "location_manager" | null {
  if (interests.some((i) => OPERATOR_INTERESTS.includes(i))) return "operator";
  if (interests.includes("sell_locations")) return "locator";
  if (interests.some((i) => BUSINESS_INTERESTS.includes(i))) return "location_manager";
  return null;
}

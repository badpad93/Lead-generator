/**
 * Capability model (Phase 1 Sprint 2).
 *
 * One identity can hold several capabilities at once: an operator can also
 * run a coffee program, own a storefront and hold approved locator access.
 * Capabilities are derived ONLY from server-verified facts: account role,
 * staff/admin status, locator approval, program enrollment, partner records
 * and paid entitlements. Stated interests are never an input, so choosing
 * "Sell or locate vending locations" during onboarding grants nothing.
 *
 * The resolver is pure (safe for client bundles and unit tests). The server
 * loader in ./server gathers the facts; navigation and dashboards consume
 * the result. Pages and APIs keep their own server-side guards: this model
 * decides what to SHOW, never what a request may DO.
 */
import { locatorState, type LocatorState, type LocatorProfileFields } from "@/lib/locatorApproval";

export type Capability =
  | "operator_tools"
  | "coffee_program"
  | "coffee_ordering"
  | "storefront_owner"
  | "storefront_setup"
  | "storefront_customer"
  | "locator_applicant"
  | "locator_tools"
  | "placement_partner"
  | "supplier"
  | "supplier_applicant"
  | "business"
  | "lead_generator"
  | "sales_staff"
  | "admin";

/** The primary experience: which home and navigation an account sees. */
export type AccountKind = "admin" | "staff" | "operator" | "locator" | "supplier" | "coffee_customer" | "business";

export interface CapabilityFacts {
  role: string | null;
  isAdmin: boolean;
  locatorStatus: string | null;
  profile: LocatorProfileFields | null;
  coffeeAccessEnabled: boolean;
  /** Status of a storefront the account owns, or null. */
  storefrontOwnerStatus: string | null;
  /** Slug of an APPROVED storefront the account is enrolled with, or null. */
  storefrontEnrolledSlug: string | null;
  placementPartnerActive: boolean;
  /** manufacturer_partners.status for the account, or null. */
  manufacturerStatus: string | null;
  leadGeneratorAccess: boolean;
}

export interface ResolvedCapabilities {
  kind: AccountKind;
  capabilities: Capability[];
  locatorState: LocatorState | null;
  storefrontSlug: string | null;
  /** True for invite-created storefront customers the proxy restricts. */
  storefrontLocked: boolean;
}

export const STAFF_ROLES = new Set(["sales", "sales_manager", "director_of_sales", "market_leader"]);
const SUPPLIER_ACTIVE = new Set(["approved", "active"]);
/** Submitted applications only: an unsent draft changes nothing. */
const SUPPLIER_APPLYING = new Set(["submitted", "pending_review", "changes_requested"]);
const BUSINESS_ROLES = new Set(["location_manager", "requestor"]);

function supplierCaps(status: string | null): Capability[] {
  if (!status) return [];
  if (SUPPLIER_ACTIVE.has(status)) return ["supplier"];
  return SUPPLIER_APPLYING.has(status) ? ["supplier_applicant"] : [];
}

function storefrontCaps(f: CapabilityFacts, operatorLike: boolean): Capability[] {
  if (f.storefrontOwnerStatus) return ["storefront_owner"];
  const caps: Capability[] = [];
  if (f.storefrontEnrolledSlug) caps.push("storefront_customer");
  else if (operatorLike) caps.push("storefront_setup");
  return caps;
}

function locatorCaps(f: CapabilityFacts, state: LocatorState | null): Capability[] {
  const caps: Capability[] = [];
  if (state === "approved" || f.placementPartnerActive) caps.push("locator_tools");
  else if (state) caps.push("locator_applicant");
  if (f.placementPartnerActive) caps.push("placement_partner");
  return caps;
}

function coffeeCaps(f: CapabilityFacts, operatorLike: boolean): Capability[] {
  const caps: Capability[] = [];
  if (f.coffeeAccessEnabled && operatorLike) caps.push("coffee_program");
  if (f.coffeeAccessEnabled || f.storefrontEnrolledSlug) caps.push("coffee_ordering");
  return caps;
}

function roleCaps(f: CapabilityFacts, operatorLike: boolean): Capability[] {
  const caps: Capability[] = [];
  if (operatorLike) caps.push("operator_tools");
  if (BUSINESS_ROLES.has(f.role ?? "")) caps.push("business");
  if (f.leadGeneratorAccess) caps.push("lead_generator");
  if (STAFF_ROLES.has(f.role ?? "")) caps.push("sales_staff");
  if (f.isAdmin) caps.push("admin");
  return caps;
}

type KindRule = [AccountKind, (f: CapabilityFacts, caps: Set<Capability>) => boolean];

/**
 * First matching rule wins. An approved supplier is a staff-reviewed
 * relationship, so it outranks the default operator role; a supplier
 * still applying keeps whatever experience their role gives them.
 */
const KIND_RULES: KindRule[] = [
  ["admin", (_f, c) => c.has("admin")],
  ["staff", (_f, c) => c.has("sales_staff")],
  ["supplier", (_f, c) => c.has("supplier")],
  ["operator", (_f, c) => c.has("operator_tools")],
  ["locator", (f, c) => c.has("locator_tools") || c.has("locator_applicant") || f.role === "placement_partner"],
  ["supplier", (f, c) => c.has("supplier_applicant") || f.role === "manufacturer_partner"],
  ["coffee_customer", (f, c) => c.has("coffee_ordering") || f.role === "customer"],
  ["business", (_f, c) => c.has("business")],
];

function kindFor(f: CapabilityFacts, caps: Set<Capability>): AccountKind {
  return KIND_RULES.find(([, test]) => test(f, caps))?.[0] ?? "operator";
}

export function resolveCapabilities(f: CapabilityFacts): ResolvedCapabilities {
  const operatorLike = f.role === "operator" || f.isAdmin;
  const state = locatorState(f.role, f.locatorStatus, f.profile ?? undefined);
  const caps = new Set<Capability>([
    ...roleCaps(f, operatorLike),
    ...coffeeCaps(f, operatorLike),
    ...storefrontCaps(f, operatorLike),
    ...locatorCaps(f, state),
    ...supplierCaps(f.manufacturerStatus),
  ]);
  const kind = kindFor(f, caps);
  return {
    kind,
    capabilities: [...caps].sort(),
    locatorState: state,
    storefrontSlug: f.storefrontEnrolledSlug,
    storefrontLocked: f.role === "customer" && !!f.storefrontEnrolledSlug && !f.isAdmin && !f.storefrontOwnerStatus,
  };
}

export function has(r: Pick<ResolvedCapabilities, "capabilities">, c: Capability): boolean {
  return r.capabilities.includes(c);
}

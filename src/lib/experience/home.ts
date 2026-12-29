/**
 * Personalized home: shared shapes and pure derivations (launch progress,
 * attention items). Safe for client components. Data comes from the
 * server loader in ./homeData; nothing here invents a number.
 */
import type { AccountKind, Capability, ResolvedCapabilities } from "@/lib/capabilities/model";
import type { InterestKey } from "./interests";
import type { LocatorNotice } from "@/lib/locatorApproval";
import type { GuideView } from "@/lib/journeys/view";

export interface RecentItem {
  id: string;
  title: string;
  status: string;
  href: string;
  date: string | null;
  amount?: number | null;
}

export interface OperatorHome {
  savedLocations: number;
  openLocationRequests: number;
  listings: number;
  equipmentPurchases: number;
  placementContracts: number;
  activeOrders: RecentItem[];
  financing: { status: string; date: string | null } | null;
}

export interface CoffeeHome {
  recentOrders: RecentItem[];
  openOrders: number;
  lastOrderId: string | null;
  storefront: { status: string; name: string; customers: number } | null;
}

export interface LocatorHome {
  openContracts: number;
  submissions: { total: number; pending: number; accepted: number; rejected: number };
  earnings: { pending: number; paid: number };
  recentSubmissions: RecentItem[];
}

export interface BusinessHome {
  requests: RecentItem[];
}

export interface SupplierHome {
  status: string | null;
  openOrders: number;
}

export interface HomeSummary {
  kind: AccountKind;
  capabilities: Capability[];
  locatorState: ResolvedCapabilities["locatorState"];
  storefrontSlug: string | null;
  firstName: string;
  interests: InterestKey[];
  onboarded: boolean;
  locatorNotice: LocatorNotice | null;
  /** REV-02: featured placement is arranged by the team; shown, never sold. */
  featured: boolean;
  operator?: OperatorHome;
  coffee?: CoffeeHome;
  locator?: LocatorHome;
  business?: BusinessHome;
  supplier?: SupplierHome;
  /** S4-01C guided journeys; null for staff and storefront-only accounts. */
  guide?: GuideView | null;
}

export interface LaunchStep {
  key: string;
  label: string;
  href: string;
  done: boolean;
}

/** New-operator launch checklist, every "done" backed by a real record. */
export function launchSteps(h: Pick<HomeSummary, "onboarded" | "operator">): LaunchStep[] {
  const o = h.operator;
  return [
    { key: "goals", label: "Tell us your goals", href: "/welcome", done: h.onboarded },
    { key: "equipment", label: "Choose your equipment", href: "/smart-coolers", done: (o?.equipmentPurchases ?? 0) > 0 },
    { key: "financing", label: "Apply for financing", href: "/financing", done: !!o?.financing },
    { key: "location", label: "Line up your first location", href: "/browse-requests", done: (o?.savedLocations ?? 0) + (o?.placementContracts ?? 0) > 0 },
  ];
}

/** An operator with any real activity gets the established dashboard. */
export function isEstablishedOperator(h: Pick<HomeSummary, "operator" | "coffee">): boolean {
  const o = h.operator;
  if (!o) return false;
  const activity = o.listings + o.equipmentPurchases + o.placementContracts + o.activeOrders.length + (h.coffee?.recentOrders.length ?? 0);
  return activity > 0;
}

export function formatMoney(n: number | null | undefined): string {
  return `$${Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const STATUS_LABELS: Record<string, string> = {
  awaiting_payment: "Awaiting payment",
  pending_payment: "Awaiting payment",
  in_progress: "In progress",
  waiting_on_customer: "Needs your input",
  waiting_on_vendor: "With our team",
  ready_to_begin: "Ready to begin",
  not_started: "Not started",
  on_hold: "On hold",
  at_risk: "In progress",
  overdue: "In progress",
  pending_verification: "Pending verification",
  changes_requested: "Changes requested",
};

export function statusLabel(s: string | null | undefined): string {
  if (!s) return "";
  return STATUS_LABELS[s] ?? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
}

export interface Recommendation {
  key: string;
  title: string;
  body: string;
  href: string;
  cta: string;
}

type RecRule = { key: string; when: (h: HomeSummary, caps: Set<Capability>) => boolean; rec: Omit<Recommendation, "key"> };

const has = (h: HomeSummary, i: InterestKey) => h.interests.includes(i);

/**
 * Contextual next steps: something the person said they want that their
 * account does not do yet. No promotions; nothing shown without a reason.
 */
const REC_RULES: RecRule[] = [
  {
    key: "coffee",
    when: (h, c) => has(h, "offer_coffee") && c.has("operator_tools") && !c.has("coffee_program"),
    rec: { title: "Add a coffee program", body: "You said you want to offer coffee. Enroll to order coffee and set up a storefront for your customers.", href: "/coffee/apply", cta: "Enroll in the coffee program" },
  },
  {
    key: "storefront",
    when: (_h, c) => c.has("coffee_program") && c.has("storefront_setup"),
    rec: { title: "Give your customers a storefront", body: "Your own branded page where your coffee customers reorder.", href: "/coffee/storefront", cta: "Set up my storefront" },
  },
  {
    key: "locating",
    when: (h, c) => has(h, "sell_locations") && c.has("operator_tools") && !c.has("locator_tools"),
    rec: { title: "Earn from the locations you find", body: "Become a placement provider to fill operator requests and get paid.", href: "/placement/onboarding", cta: "Start the placement provider application" },
  },
  {
    key: "location-services",
    when: (h, c) => has(h, "find_locations") && c.has("operator_tools") && (h.operator?.placementContracts ?? 0) === 0,
    rec: { title: "Let our team find locations", body: "Tell us your market and machine types and a locator works on placements for you.", href: "/request-location", cta: "Request location services" },
  },
  {
    key: "supplier",
    when: (h, c) => has(h, "sell_products") && !c.has("supplier") && !c.has("supplier_applicant"),
    rec: { title: "Apply as a supplier", body: "Manufacturers and wholesalers can list equipment and fulfill orders through Vending Connector.", href: "/manufacturer/apply", cta: "Start the supplier application" },
  },
  {
    key: "workplace-coffee",
    when: (h, c) => has(h, "workplace_coffee") && !c.has("coffee_ordering"),
    rec: { title: "Coffee for your workplace", body: "Enroll to order commercial coffee for your office or business.", href: "/coffee/apply", cta: "Get started with coffee" },
  },
  {
    key: "vending",
    when: (h, c) => has(h, "business_vending") && c.has("business") && (h.business?.requests.length ?? 0) === 0,
    rec: { title: "Request vending for your location", body: "Describe your location and operators who serve your area can respond.", href: "/post-request", cta: "Post a vending request" },
  },
];

export function recommendations(h: HomeSummary, max = 2): Recommendation[] {
  const caps = new Set(h.capabilities);
  return REC_RULES.filter((r) => r.when(h, caps)).slice(0, max).map((r) => ({ key: r.key, ...r.rec }));
}

/** Things waiting on the person, from their own records. */
export function attentionItems(h: Pick<HomeSummary, "operator" | "coffee" | "locator">): RecentItem[] {
  const waiting = (h.operator?.activeOrders ?? []).filter((o) => o.status === "waiting_on_customer" || o.status === "pending_payment");
  const unpaid = (h.coffee?.recentOrders ?? []).filter((o) => o.status === "awaiting_payment");
  return [...waiting, ...unpaid];
}

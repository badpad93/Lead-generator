/**
 * Personalized home: shared shapes and pure derivations (launch progress,
 * attention items). Safe for client components. Data comes from the
 * server loader in ./homeData; nothing here invents a number.
 */
import type { AccountKind, Capability, ResolvedCapabilities } from "@/lib/capabilities/model";
import type { InterestKey } from "./interests";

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
  operator?: OperatorHome;
  coffee?: CoffeeHome;
  locator?: LocatorHome;
  business?: BusinessHome;
  supplier?: SupplierHome;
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

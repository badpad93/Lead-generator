/**
 * Server loader for the personalized home. Reads only the signed-in
 * account's own records (plus the public count of open location requests)
 * with the service-role client; every query is best-effort so one failing
 * table never blanks the whole home. Server only.
 */
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCapabilities } from "@/lib/capabilities/server";
import { has, type ResolvedCapabilities } from "@/lib/capabilities/model";
import { sanitizeInterests } from "./interests";
import { locatorStatusNotice } from "@/lib/locatorApproval";
import { loadGuideView } from "@/lib/journeys/server/guideData";
import type { GuideView } from "@/lib/journeys/view";
import type { BusinessHome, CoffeeHome, HomeSummary, LocatorHome, OperatorHome, RecentItem, SupplierHome } from "./home";

type Row = Record<string, unknown>;
const CLOSED_WORKFLOW = new Set(["completed", "cancelled", "refunded", "expired", "draft"]);
const OPEN_COFFEE = new Set(["awaiting_payment", "pending", "processing", "shipped"]);
const PAID_PAYOUT = new Set(["paid"]);
const PENDING_PAYOUT = new Set(["awaiting_collection", "queued", "sent_to_qb"]);

async function rows(q: PromiseLike<{ data: unknown }>): Promise<Row[]> {
  try {
    const { data } = await q;
    return Array.isArray(data) ? (data as Row[]) : [];
  } catch {
    return [];
  }
}

const str = (v: unknown): string => (v == null ? "" : String(v));
const sum = (list: Row[], pick: (r: Row) => boolean): number =>
  list.filter(pick).reduce((n, r) => n + Number(r.amount ?? 0), 0);

async function operatorHome(userId: string, email: string): Promise<OperatorHome> {
  const db = supabaseAdmin;
  const [saved, open, listings, coolers, machines, contracts, workflows, financing] = await Promise.all([
    rows(db.from("saved_requests").select("id").eq("operator_id", userId).limit(500)),
    rows(db.from("vending_requests").select("id").eq("status", "open").eq("is_public", true).limit(1000)),
    rows(db.from("user_listings").select("id, status").eq("seller_id", userId).limit(200)),
    rows(db.from("smart_cooler_purchases").select("id").eq("user_id", userId).limit(100)),
    email ? rows(db.from("machine_listing_purchases").select("id, status").ilike("email", email).limit(100)) : Promise.resolve([]),
    rows(db.from("placement_contracts").select("id").eq("operator_profile_id", userId).limit(100)),
    rows(db.from("workflows").select("id, title, overall_status, updated_at").eq("customer_id", userId).order("updated_at", { ascending: false }).limit(20)),
    rows(db.from("financing_applications").select("status, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(1)),
  ]);
  const activeOrders: RecentItem[] = workflows
    .filter((w) => !CLOSED_WORKFLOW.has(str(w.overall_status)))
    .slice(0, 4)
    .map((w) => ({ id: str(w.id), title: str(w.title) || "Order", status: str(w.overall_status), href: `/account/workflows/${str(w.id)}`, date: str(w.updated_at) || null }));
  const paidMachines = machines.filter((m) => str(m.status) === "completed").length;
  return {
    savedLocations: saved.length,
    openLocationRequests: open.length,
    listings: listings.filter((l) => ["active", "pending_verification"].includes(str(l.status))).length,
    equipmentPurchases: coolers.length + paidMachines,
    placementContracts: contracts.length,
    activeOrders,
    financing: financing[0] ? { status: str(financing[0].status), date: str(financing[0].created_at) || null } : null,
  };
}

async function storefrontHome(userId: string): Promise<CoffeeHome["storefront"]> {
  const [tenant] = await rows(supabaseAdmin.from("storefront_tenants").select("id, status, display_name").eq("owner_profile_id", userId).limit(1));
  if (!tenant) return null;
  const customers = await rows(supabaseAdmin.from("profiles").select("id").eq("storefront_tenant_id", str(tenant.id)).limit(1000));
  return { status: str(tenant.status), name: str(tenant.display_name), customers: customers.length };
}

async function coffeeHome(userId: string, r: ResolvedCapabilities): Promise<CoffeeHome> {
  const [orders, storefront] = await Promise.all([
    rows(supabaseAdmin.from("coffee_orders").select("id, order_number, status, total, created_at").eq("operator_id", userId).order("created_at", { ascending: false }).limit(20)),
    has(r, "storefront_owner") ? storefrontHome(userId) : Promise.resolve(null),
  ]);
  const recentOrders: RecentItem[] = orders.slice(0, 4).map((o) => ({
    id: str(o.id), title: str(o.order_number) || "Coffee order", status: str(o.status), href: `/coffee/orders/${str(o.id)}`, date: str(o.created_at) || null, amount: Number(o.total ?? 0),
  }));
  const reorderable = orders.find((o) => str(o.status) !== "cancelled" && str(o.status) !== "awaiting_payment");
  return {
    recentOrders,
    openOrders: orders.filter((o) => OPEN_COFFEE.has(str(o.status))).length,
    lastOrderId: reorderable ? str(reorderable.id) : null,
    storefront,
  };
}

async function locatorHome(userId: string): Promise<LocatorHome> {
  const db = supabaseAdmin;
  const [contracts, subs, payouts] = await Promise.all([
    rows(db.from("placement_contracts").select("id").in("status", ["open", "in_progress"]).limit(1000)),
    rows(db.from("placement_submissions").select("id, business_name, city, state, admin_status, operator_status, created_at").eq("partner_id", userId).order("created_at", { ascending: false }).limit(200)),
    rows(db.from("marketplace_payouts").select("amount, status").eq("partner_id", userId).limit(500)),
  ]);
  const accepted = subs.filter((s) => str(s.operator_status) === "accepted").length;
  const rejected = subs.filter((s) => str(s.admin_status) === "rejected" || str(s.operator_status) === "rejected").length;
  return {
    openContracts: contracts.length,
    submissions: { total: subs.length, accepted, rejected, pending: subs.length - accepted - rejected },
    earnings: { pending: sum(payouts, (p) => PENDING_PAYOUT.has(str(p.status))), paid: sum(payouts, (p) => PAID_PAYOUT.has(str(p.status))) },
    recentSubmissions: subs.slice(0, 4).map((s) => ({
      id: str(s.id), title: str(s.business_name) || "Location", status: str(s.operator_status) === "pending" ? str(s.admin_status) : str(s.operator_status),
      href: `/placement/submissions/${str(s.id)}`, date: str(s.created_at) || null,
    })),
  };
}

async function businessHome(userId: string): Promise<BusinessHome> {
  const list = await rows(supabaseAdmin.from("vending_requests").select("id, title, status, created_at").eq("created_by", userId).order("created_at", { ascending: false }).limit(10));
  return { requests: list.map((q) => ({ id: str(q.id), title: str(q.title) || "Vending request", status: str(q.status), href: `/requests/${str(q.id)}`, date: str(q.created_at) || null })) };
}

async function supplierHome(userId: string): Promise<SupplierHome> {
  const [partner] = await rows(supabaseAdmin.from("manufacturer_partners").select("status").eq("id", userId).limit(1));
  const orders = await rows(supabaseAdmin.from("machine_listing_purchases").select("id, status").eq("manufacturer_partner_id", userId).limit(500));
  return { status: partner ? str(partner.status) : null, openOrders: orders.filter((o) => str(o.status) === "completed").length };
}

type Section = Partial<Pick<HomeSummary, "operator" | "coffee" | "locator" | "business" | "supplier">>;

type Loader = [boolean, () => Promise<Section>];

function sectionLoaders(user: User, r: ResolvedCapabilities): Array<Promise<Section>> {
  const any = (...caps: Parameters<typeof has>[1][]) => caps.some((c) => has(r, c));
  const table: Loader[] = [
    [any("operator_tools"), () => operatorHome(user.id, user.email ?? "").then((operator) => ({ operator }))],
    [any("coffee_ordering", "storefront_owner"), () => coffeeHome(user.id, r).then((coffee) => ({ coffee }))],
    [any("locator_tools"), () => locatorHome(user.id).then((locator) => ({ locator }))],
    [any("business"), () => businessHome(user.id).then((business) => ({ business }))],
    [any("supplier", "supplier_applicant"), () => supplierHome(user.id).then((supplier) => ({ supplier }))],
  ];
  return table.filter(([on]) => on).map(([, load]) => load());
}

function noticeFor(user: User, r: Awaited<ReturnType<typeof getCapabilities>>) {
  const note = (user.app_metadata ?? {}).locator_review_note;
  const p = r.profile;
  return locatorStatusNotice(p?.role, p?.locator_status, p, typeof note === "string" ? note : null);
}

/** Guided journeys are for customers: not staff, and not storefront-only accounts the proxy restricts. */
function guideFor(user: User, r: ResolvedCapabilities): Promise<GuideView | null> {
  if (r.kind === "admin" || r.kind === "staff" || r.storefrontLocked) return Promise.resolve(null);
  return loadGuideView(user, r).catch(() => null);
}

export async function loadHomeSummary(user: User): Promise<HomeSummary> {
  const r = await getCapabilities(user);
  const [sections, guide] = await Promise.all([Promise.all(sectionLoaders(user, r)), guideFor(user, r)]);
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = str(r.profile?.full_name) || str(meta.full_name);

  return {
    kind: r.kind,
    capabilities: r.capabilities,
    locatorState: r.locatorState,
    storefrontSlug: r.storefrontSlug,
    firstName: name.split(" ")[0] || "there",
    interests: sanitizeInterests(meta.interests),
    onboarded: !!meta.onboarding_completed_at,
    locatorNotice: noticeFor(user, r),
    featured: r.profile?.featured === true,
    guide,
    ...Object.assign({}, ...sections),
  };
}

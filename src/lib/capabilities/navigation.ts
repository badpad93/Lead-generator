/**
 * Personalized navigation built from resolved capabilities (pure).
 *
 * Rules: at most seven primary groups; settings, support and account links
 * live in the secondary (account) menu; every link points at a page that
 * exists today and that the account is entitled to use. Hiding a link is a
 * convenience only: each page and API enforces its own access on the server.
 */
import { has, type ResolvedCapabilities } from "./model";

export interface NavItem {
  label: string;
  href: string;
  description?: string;
}

export interface NavGroup {
  label: string;
  /** Direct link when the group has a single destination. */
  href?: string;
  items?: NavItem[];
}

export interface Navigation {
  home: string;
  groups: NavGroup[];
  secondary: NavItem[];
}

export const MAX_PRIMARY_GROUPS = 7;
export const SUPPORT_PHONE_HREF = "tel:+18888511462";

type R = Pick<ResolvedCapabilities, "kind" | "capabilities" | "locatorState" | "storefrontSlug" | "storefrontLocked">;

const group = (label: string, items: NavItem[]): NavGroup | null => (items.length ? { label, items } : null);
const link = (label: string, href: string): NavGroup => ({ label, href });
const compact = (groups: Array<NavGroup | null | false>): NavGroup[] =>
  groups.filter((g): g is NavGroup => !!g).slice(0, MAX_PRIMARY_GROUPS);

/** S4-02A: equipment destinations for guests and members, with new and used kept separate. */
export function equipmentItems(): NavItem[] {
  return [
    { label: "Shop New Machines", href: "/explore#machines", description: "New vending machines" },
    { label: "AI Smart Coolers", href: "/smart-coolers", description: "AI vending and grab-and-go coolers" },
    { label: "Vending Trader", href: "/vending-trader", description: "Buy & sell used equipment" },
    { label: "Sell Your Machine", href: "/vending-trader/sell", description: "List equipment you no longer need" },
  ];
}

/** Members also get the financing overview here; the application stays the top-level Financing link. */
function equipment(): NavGroup {
  return {
    label: "Equipment",
    items: [...equipmentItems(), { label: "Equipment Financing", href: "/services/financing", description: "Ways to pay for equipment over time" }],
  };
}

function locatorWork(): NavItem[] {
  return [
    { label: "Operator Requests", href: "/placement/contracts", description: "Operators looking for locations" },
    { label: "My Submissions", href: "/placement/submissions", description: "Locations you've submitted" },
    { label: "Locator Earnings", href: "/placement/earnings", description: "Earnings and payouts" },
  ];
}

function locations(r: R): NavGroup {
  const items: NavItem[] = [
    { label: "Available Locations", href: "/browse-requests", description: "Open requests waiting for an operator" },
    { label: "Saved Locations", href: "/saved-requests", description: "Requests you're pursuing" },
    { label: "Request Location Services", href: "/request-location", description: "Have our team find locations for you" },
    { label: "My Placement Contracts", href: "/operator/contracts", description: "Location services you've ordered" },
    { label: "Locations & Routes for Sale", href: "/marketplace", description: "Buy or list a location or route" },
  ];
  return { label: "Locations", items: has(r, "locator_tools") ? [...items, ...locatorWork()] : items };
}

function storefrontItems(r: R): NavItem[] {
  if (has(r, "storefront_owner")) {
    return [
      { label: "My Storefront", href: "/coffee/storefront", description: "Your branded ordering page" },
      { label: "My Coffee Customers", href: "/coffee/storefront/customers", description: "Customers ordering through you" },
      { label: "Customer Invitations", href: "/coffee/storefront/invitations" },
      { label: "Customer Quotes", href: "/coffee/storefront/quotes" },
    ];
  }
  return has(r, "storefront_setup") ? [{ label: "Set Up My Storefront", href: "/coffee/storefront", description: "Launch a branded coffee page" }] : [];
}

function coffee(r: R): NavGroup | null {
  if (!has(r, "coffee_program") && !has(r, "storefront_owner")) return null;
  const program: NavItem[] = has(r, "coffee_program")
    ? [
        { label: "Order Coffee", href: "/coffee", description: "Catalog and ordering" },
        { label: "Coffee Order History", href: "/coffee/orders" },
        { label: "Pricing Proposals", href: "/coffee/pricing-calculator", description: "Price coffee for a prospect" },
        { label: "Program Agreement", href: "/coffee/agreement", description: "Coffee program requirements" },
      ]
    : [];
  return group("Coffee", [...program, ...storefrontItems(r)]);
}

function orders(): NavGroup {
  return {
    label: "Orders",
    items: [
      { label: "Order Status", href: "/account/workflows", description: "Purchases and services in progress" },
      { label: "Purchases", href: "/your-leads", description: "What you've bought on the marketplace" },
      { label: "My Listings", href: "/my-listings", description: "Machines and locations you've listed" },
    ],
  };
}

function resources(extra: NavItem[] = []): NavGroup {
  return {
    label: "Resources",
    items: [
      ...extra,
      { label: "Lead Generator", href: "/tools/lead-generator", description: "Find businesses to pitch" },
      { label: "Website Services", href: "/website-builder", description: "A website for your vending business" },
      { label: "Operator Directory", href: "/browse-operators" },
      { label: "How It Works", href: "/how-it-works" },
    ],
  };
}

function operatorNav(r: R): NavGroup[] {
  return compact([link("Home", "/dashboard"), equipment(), locations(r), coffee(r), link("Financing", "/financing"), orders(), resources()]);
}

function locatorNav(r: R): NavGroup[] {
  const program: NavItem = { label: "Placement Provider Program", href: "/placement" };
  if (!has(r, "locator_tools")) {
    const fix = r.locatorState === "incomplete" || r.locatorState === "changes_requested";
    return compact([
      link("Home", "/dashboard"),
      fix && link("My Application", "/complete-profile"),
      group("Resources", [program, { label: "How It Works", href: "/how-it-works" }]),
    ]);
  }
  return compact([
    link("Home", "/dashboard"),
    link("Operator Requests", "/placement/contracts"),
    link("Available Locations", "/browse-requests"),
    group("My Locations", [
      { label: "My Submissions", href: "/placement/submissions" },
      { label: "My Listings", href: "/my-listings" },
      { label: "List a Location", href: "/listings/new" },
    ]),
    group("Earnings", [
      { label: "Earnings", href: "/placement/earnings" },
      { label: "Payouts", href: "/placement/payouts" },
    ]),
    group("Resources", [program, { label: "Lead Generator", href: "/tools/lead-generator" }, { label: "How It Works", href: "/how-it-works" }]),
  ]);
}

function coffeeCustomerNav(r: R): NavGroup[] {
  const order = r.storefrontSlug ? `/coffee/o/${r.storefrontSlug}` : "/coffee";
  return compact([
    link("Home", r.storefrontLocked ? order : "/dashboard"),
    has(r, "coffee_ordering") && link("Order Coffee", order),
    link("Order History", "/coffee/orders"),
    has(r, "coffee_ordering") && !r.storefrontSlug && link("My Program", "/coffee/agreement"),
    link("Account", "/account/agreements"),
  ]);
}

function supplierNav(r: R): NavGroup[] {
  return compact([
    link("Home", "/dashboard"),
    has(r, "supplier") && link("Orders", "/manufacturer/orders"),
    link(has(r, "supplier") ? "Supplier Profile" : "My Application", "/manufacturer/apply"),
    group("Resources", [{ label: "Shop New Machines", href: "/explore#machines" }, { label: "How It Works", href: "/how-it-works" }]),
  ]);
}

function businessNav(r: R): NavGroup[] {
  return compact([
    link("Home", "/dashboard"),
    link("Request Vending", "/post-request"),
    link("Find Operators", "/browse-operators"),
    has(r, "coffee_ordering") && link("Order Coffee", "/coffee"),
    link("How It Works", "/how-it-works"),
  ]);
}

function staffNav(r: R): NavGroup[] {
  return compact([
    link("Home", "/dashboard"),
    link("CRM", "/sales"),
    has(r, "admin") && link("Admin", "/admin"),
    equipment(),
    locations(r),
    coffee(r),
    resources(),
  ]);
}

const BY_KIND: Record<R["kind"], (r: R) => NavGroup[]> = {
  admin: staffNav,
  staff: staffNav,
  operator: operatorNav,
  locator: locatorNav,
  supplier: supplierNav,
  coffee_customer: coffeeCustomerNav,
  business: businessNav,
};

function secondary(r: R): NavItem[] {
  const items: NavItem[] = r.storefrontLocked
    ? [{ label: "My Agreements", href: "/account/agreements" }]
    : [
        { label: "Profile & Settings", href: "/dashboard/profile" },
        { label: "My Agreements", href: "/account/agreements" },
        { label: "Order Status", href: "/account/workflows" },
        { label: "Update My Interests", href: "/welcome" },
      ];
  return [...items, { label: "Call Support", href: SUPPORT_PHONE_HREF }];
}

export function buildNavigation(r: R): Navigation {
  const groups = BY_KIND[r.kind](r);
  const home = groups[0]?.href ?? "/dashboard";
  return { home, groups, secondary: secondary(r) };
}

/** Every destination in a navigation, for tests and link checks. */
export function navHrefs(n: Navigation): string[] {
  return n.groups.flatMap((g) => (g.href ? [g.href] : (g.items ?? []).map((i) => i.href)));
}

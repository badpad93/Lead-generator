import Link from "next/link";
import { RotateCcw } from "lucide-react";
import type { CoffeeHome } from "@/lib/experience/home";
import { Empty, Items, Section, Stats } from "./ui";

/** Operator coffee program: orders, reorder, program, storefront activity. */
function coffeeStats(coffee: CoffeeHome) {
  const sf = coffee.storefront;
  const storefront = sf
    ? [
        { label: "Coffee customers", value: sf.customers, href: "/coffee/storefront/customers" },
        { label: `Storefront: ${sf.status}`, value: sf.name || "Storefront", href: "/coffee/storefront" },
      ]
    : [
        { label: "Coffee customers", value: 0, href: "/coffee/storefront" },
        { label: "No storefront yet", value: "Set up", href: "/coffee/storefront" },
      ];
  return [
    { label: "Open coffee orders", value: coffee.openOrders, href: "/coffee/orders" },
    ...storefront,
    { label: "Program agreement", value: "View", href: "/coffee/agreement" },
  ];
}

function CoffeeActions({ coffee, hasProgram }: { coffee: CoffeeHome; hasProgram: boolean }) {
  return (
    <div className="grid gap-2">
      {coffee.lastOrderId && <Reorder orderId={coffee.lastOrderId} />}
      {hasProgram && <ActionLink href="/coffee" label="Order coffee and supplies" />}
      {hasProgram && <ActionLink href="/coffee/pricing-calculator" label="Price coffee for a prospect" />}
      {coffee.storefront && <ActionLink href="/coffee/storefront/invitations" label="Invite a customer to your storefront" />}
    </div>
  );
}

export function OperatorCoffee({ coffee, hasProgram }: { coffee: CoffeeHome; hasProgram: boolean }) {
  return (
    <div className="space-y-4" data-testid="home-coffee">
      <h2 className="text-lg font-bold text-navy">Coffee</h2>
      <Stats stats={coffeeStats(coffee)} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Recent coffee orders" action={{ label: "All orders", href: "/coffee/orders" }}>
          <Items items={coffee.recentOrders} empty={<Empty text="No coffee orders yet." cta={hasProgram ? { label: "Order coffee", href: "/coffee" } : undefined} />} />
        </Section>
        <Section title="Quick actions">
          <CoffeeActions coffee={coffee} hasProgram={hasProgram} />
        </Section>
      </div>
    </div>
  );
}

function ActionLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-navy hover:bg-navy-50">
      {label}
    </Link>
  );
}

/** Reorder runs on the order page, which shows the items before checkout. */
export function Reorder({ orderId }: { orderId: string }) {
  return (
    <Link href={`/coffee/orders/${orderId}`} className="flex items-center gap-2 rounded-xl bg-green-primary px-4 py-3 text-sm font-semibold text-navy hover:bg-green-hover" data-testid="quick-reorder">
      <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reorder your last order
    </Link>
  );
}

function ProgramCard({ openOrders, showAgreement }: { openOrders: number; showAgreement: boolean }) {
  return (
    <Section title="Your program">
      <p className="text-sm text-gray-600">{openOrders === 1 ? "1 order in progress." : `${openOrders} orders in progress.`}</p>
      {showAgreement && (
        <Link href="/coffee/agreement" className="mt-3 inline-block text-sm font-semibold text-green-dark hover:underline">
          Program requirements and agreement
        </Link>
      )}
      <p className="mt-4 text-sm text-gray-600">
        Need help with an order? <a href="tel:+18888511462" className="font-semibold text-navy underline">Call support</a>.
      </p>
    </Section>
  );
}

/** Coffee-only customer: reorder first, then orders and the program. */
export function CoffeeCustomer({ coffee, storefrontSlug }: { coffee: CoffeeHome | undefined; storefrontSlug: string | null }) {
  const orderHref = storefrontSlug ? `/coffee/o/${storefrontSlug}` : "/coffee";
  const orders = coffee?.recentOrders ?? [];
  return (
    <div className="space-y-4" data-testid="home-coffee-customer">
      <div className="flex flex-col gap-3 sm:flex-row">
        {coffee?.lastOrderId && <Reorder orderId={coffee.lastOrderId} />}
        <Link href={orderHref} className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-semibold text-navy hover:bg-navy-50">
          Order coffee
        </Link>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Your orders" action={{ label: "Order history", href: "/coffee/orders" }}>
          <Items items={orders} empty={<Empty text="You haven't ordered yet." cta={{ label: "Browse coffee", href: orderHref }} />} />
        </Section>
        <ProgramCard openOrders={coffee?.openOrders ?? 0} showAgreement={!storefrontSlug} />
      </div>
    </div>
  );
}

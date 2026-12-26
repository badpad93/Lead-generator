import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { statusLabel, type HomeSummary } from "@/lib/experience/home";
import { Empty, Items, QuickLinks, Section } from "./ui";

export function BusinessHome({ h }: { h: HomeSummary }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-testid="home-business">
      <div className="lg:col-span-2">
        <Section title="Your vending requests" action={{ label: "New request", href: "/post-request" }}>
          <Items items={h.business?.requests ?? []} empty={<Empty text="Tell operators what your location needs." cta={{ label: "Post a vending request", href: "/post-request" }} />} />
        </Section>
      </div>
      <Section title="Find an operator">
        <p className="text-sm text-gray-600">Browse vending operators who serve your area.</p>
        <Link href="/browse-operators" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-green-dark hover:underline">
          Operator directory <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </Section>
    </div>
  );
}

function SupplierOrders({ count }: { count: number }) {
  return (
    <Section title="Orders to fulfill" action={{ label: "Fulfillment portal", href: "/manufacturer/orders" }}>
      <p className="text-sm text-gray-700">
        <strong className="text-2xl text-navy">{count}</strong> paid order{count === 1 ? "" : "s"} assigned to you.
      </p>
    </Section>
  );
}

function SupplierApplication({ status }: { status: string | null }) {
  return (
    <Section title="Your supplier application" action={{ label: "Open application", href: "/manufacturer/apply" }}>
      <p className="text-sm text-gray-700">
        Status: <strong className="text-navy">{statusLabel(status) || "Not started"}</strong>. We&apos;ll email you when the team decides.
      </p>
    </Section>
  );
}

export function SupplierHome({ h }: { h: HomeSummary }) {
  const s = h.supplier ?? { status: null, openOrders: 0 };
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="home-supplier">
      {h.capabilities.includes("supplier") ? <SupplierOrders count={s.openOrders} /> : <SupplierApplication status={s.status} />}
      <Section title="Resources">
        <QuickLinks links={[{ label: "Machines for sale", href: "/machines-for-sale" }, { label: "How it works", href: "/how-it-works" }]} />
      </Section>
    </div>
  );
}

export function StaffHome({ h }: { h: HomeSummary }) {
  const links = [{ label: "CRM workspace", href: "/sales" }];
  if (h.capabilities.includes("admin")) links.push({ label: "Admin panel", href: "/admin" });
  return (
    <div data-testid="home-staff">
      <Section title="Your workspaces">
        <QuickLinks links={links} />
      </Section>
    </div>
  );
}

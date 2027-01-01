import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LocationCard, LocatorCard, MachineCard, RouteCard, SmartCoolerCard, UsedMachineCard } from "@/app/components/discovery/PreviewCards";
import type { OpportunitySection } from "@/lib/journeys/view";

/**
 * E. Relevant opportunities: live public inventory that matches the
 * customer's goals (same allowlisted preview shapes as the homepage).
 * Never placeholders; with nothing live, useful next steps instead.
 */

const EVENT = "dashboard_opportunity_click";

function Cards({ s }: { s: OpportunitySection }) {
  switch (s.category) {
    case "locations":
      return <>{s.items.map((p) => <LocationCard key={p.id} p={p} event={EVENT} />)}</>;
    case "machines":
      return <>{s.items.map((p) => <MachineCard key={p.id} p={p} event={EVENT} />)}</>;
    case "usedMachines":
      return <>{s.items.map((p) => <UsedMachineCard key={p.id} p={p} event={EVENT} unlock="See price and details" />)}</>;
    case "smartCoolers":
      return <>{s.items.map((p) => <SmartCoolerCard key={p.id} p={p} event={EVENT} />)}</>;
    case "routes":
      return <>{s.items.map((p) => <RouteCard key={p.id} p={p} event={EVENT} />)}</>;
    default:
      return <>{s.items.map((p) => <LocatorCard key={p.id} p={p} event={EVENT} />)}</>;
  }
}

export function Opportunities({ sections, relevant }: { sections: OpportunitySection[]; relevant: boolean }) {
  if (!relevant) return null;
  if (sections.length === 0) {
    return (
      <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="opps-title" data-testid="opportunities" data-empty="true">
        <h2 id="opps-title" className="text-lg font-bold text-navy">
          Relevant opportunities
        </h2>
        <p className="mt-1 text-sm text-gray-600">Nothing on the marketplace matches your goals right now. New listings appear here as soon as they go live.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/how-it-works#use-case" className="rounded-full border border-gray-200 px-4 py-2 text-sm font-semibold text-navy hover:bg-navy-50">See every service</Link>
          <Link href="/how-it-works" className="rounded-full border border-gray-200 px-4 py-2 text-sm font-semibold text-navy hover:bg-navy-50">How it works</Link>
        </div>
      </section>
    );
  }
  return (
    <section className="space-y-5" aria-labelledby="opps-title" data-testid="opportunities">
      <h2 id="opps-title" className="text-lg font-bold text-navy">
        Relevant opportunities
      </h2>
      {sections.map((s) => (
        <div key={s.category} data-category={s.category}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="font-semibold text-navy">
              {s.title} <span className="text-sm font-normal text-gray-500">({s.count} live)</span>
            </h3>
            <Link href={s.href} className="inline-flex items-center gap-1 text-sm font-semibold text-green-dark hover:underline">
              {s.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Cards s={s} />
          </div>
        </div>
      ))}
    </section>
  );
}

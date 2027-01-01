import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import type { ReactNode } from "react";
import TrackedLink from "@/app/components/experience/TrackedLink";
import ServiceIcon from "@/app/components/experience/ServiceIcon";
import GuestOnly from "@/app/components/discovery/GuestOnly";
import { LocationCard, LocatorCard, MachineCard, RouteCard, SmartCoolerCard, UsedMachineCard } from "@/app/components/discovery/PreviewCards";
import { getMarketplacePreviews } from "@/lib/discovery/previews";
import { ACCESS_LEVELS, MARKETPLACE_CATEGORIES, categoryById, type CategoryId } from "@/lib/discovery/categories";
import { socialMetadata } from "@/lib/experience/socialMetadata";
import { serviceBySlug } from "@/lib/experience/services";

/**
 * Public marketplace discovery (Sprint 3). A preview of every live
 * marketplace on Vending Connector, built from the allowlisted preview
 * shapes only. Details, prices and purchase options stay on the real pages.
 */

const TITLE = "Explore the Vending Marketplace";
const DESCRIPTION =
  "Browse a live preview of vending location opportunities, smart coolers, new and used vending machines, routes for sale, commercial coffee and locator opportunities on Vending Connector.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/explore" },
  ...socialMetadata({ title: `${TITLE} | Vending Connector`, description: DESCRIPTION, path: "/explore" }),
};

export const dynamic = "force-dynamic";

const EVENT = "explore_marketplace_click";

function Hero() {
  return (
    <section className="bg-navy text-white">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20 lg:px-8">
        <p className="text-sm font-semibold uppercase tracking-wider text-green-primary">Marketplace</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">{TITLE}</h1>
        <p className="mt-4 max-w-2xl text-lg text-navy-100">
          A live preview of what&apos;s on Vending Connector right now. Create a free account to see full details, prices and purchase options.
        </p>
        <nav aria-label="Marketplace categories" className="-mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {MARKETPLACE_CATEGORIES.map((c) => (
            <a key={c.id} href={`#${c.id}`} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm font-medium ring-1 ring-white/15 transition-colors hover:bg-white/20">
              <ServiceIcon slug={c.icon} className="h-4 w-4 text-green-primary" />
              {c.title}
            </a>
          ))}
        </nav>
        <GuestOnly>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <TrackedLink href="/signup" event={EVENT} eventProps={{ category: "signup", place: "hero" }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy hover:bg-green-hover">
              Create Your Free Account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </TrackedLink>
            <Link href="/login?redirect=%2Fexplore" className="inline-flex items-center justify-center rounded-xl px-6 py-3.5 font-semibold text-white ring-1 ring-white/30 hover:bg-white/10">
              Sign In
            </Link>
          </div>
        </GuestOnly>
      </div>
    </section>
  );
}

function Category({ id, count, cards = [] }: { id: CategoryId; count: number; cards?: ReactNode[] }) {
  const c = categoryById(id);
  const n = c.countLabel && count > 0 ? c.countLabel(count) : null;
  return (
    // One column on phones (heading, cards, then the button); heading and
    // button share the first row on larger screens.
    <section id={id} className="grid scroll-mt-20 gap-6 border-b border-gray-100 py-12 last:border-0 md:grid-cols-[1fr_auto] md:items-end md:gap-y-8" data-testid={`explore-${id}`}>
      <div className="flex gap-4">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-dark sm:h-12 sm:w-12">
          <ServiceIcon slug={c.icon} className="h-5 w-5 sm:h-6 sm:w-6" />
        </span>
        <div>
          <h2 className="text-2xl font-bold text-navy">{c.title}</h2>
          <p className="mt-1 max-w-2xl text-gray-600">{c.blurb}</p>
          {n && <p className="mt-2 text-sm font-semibold text-green-dark">{n}</p>}
        </div>
      </div>
      <TrackedLink href={c.href} event={EVENT} eventProps={{ category: id }} className="order-last inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 font-semibold text-white hover:bg-navy-800 md:order-none">
        {c.cta}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </TrackedLink>
      {cards.length > 0 && (
        // Phones swipe through a row of cards; larger screens get a grid.
        <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 md:col-span-2 lg:grid-cols-3">
          {cards.map((card, i) => (
            <li key={i} className="w-[80%] shrink-0 snap-start sm:w-auto">
              {card}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Suppliers sell to the marketplace rather than buy from it: one line, not a category. */
function SupplierStrip() {
  const supplier = serviceBySlug("suppliers");
  if (!supplier) return null;
  return (
    <section className="border-t border-gray-100 bg-white" data-testid="explore-suppliers">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="flex items-start gap-4">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-dark">
            <ServiceIcon slug="suppliers" className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-navy">{supplier.title}</h2>
            <p className="mt-1 max-w-2xl text-gray-600">{supplier.summary}</p>
          </div>
        </div>
        <TrackedLink href={`/services/${supplier.slug}`} event={EVENT} eventProps={{ category: "suppliers" }} className="inline-flex shrink-0 items-center gap-1.5 self-start font-semibold text-green-dark hover:underline md:self-center">
          See supplier opportunities
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </TrackedLink>
      </div>
    </section>
  );
}

function AccessLevels() {
  return (
    <section className="bg-light" aria-labelledby="unlock-heading">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <h2 id="unlock-heading" className="text-3xl font-bold tracking-tight text-navy">What you unlock</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {ACCESS_LEVELS.map((level, i) => (
            <div key={level.id} className={`rounded-2xl p-6 ${i === 1 ? "bg-navy text-white" : "border border-gray-200 bg-white"}`} data-testid={`access-${level.id}`}>
              <h3 className="text-lg font-bold">{level.title}</h3>
              <p className={`text-sm ${i === 1 ? "text-navy-100" : "text-gray-500"}`}>{level.who}</p>
              <ul className="mt-4 space-y-2">
                {level.items.map((item) => (
                  <li key={item} className="flex gap-2 text-sm">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-primary" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <GuestOnly>
          <TrackedLink href="/signup" event={EVENT} eventProps={{ category: "signup", place: "unlock" }} className="mt-8 inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy hover:bg-green-hover">
            Create Your Free Account
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </TrackedLink>
        </GuestOnly>
      </div>
    </section>
  );
}

export default async function ExplorePage() {
  const pv = await getMarketplacePreviews();
  return (
    <>
      <Hero />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Category id="locations" count={pv.locations.count} cards={pv.locations.items.map((p) => <LocationCard key={p.id} p={p} event={EVENT} />)} />
        <Category id="smart-coolers" count={pv.smartCoolers.count} cards={pv.smartCoolers.items.map((p) => <SmartCoolerCard key={p.id} p={p} event={EVENT} />)} />
        <Category id="machines" count={pv.machines.count} cards={pv.machines.items.map((p) => <MachineCard key={p.id} p={p} event={EVENT} />)} />
        <Category id="vending-trader" count={pv.usedMachines.count} cards={pv.usedMachines.items.map((p) => <UsedMachineCard key={p.id} p={p} event={EVENT} />)} />
        <Category id="routes" count={pv.routes.count} cards={pv.routes.items.map((p) => <RouteCard key={p.id} p={p} event={EVENT} />)} />
        <Category id="coffee" count={0} />
        <Category id="locators" count={pv.locatorOpportunities.count} cards={pv.locatorOpportunities.items.map((p) => <LocatorCard key={p.id} p={p} event={EVENT} />)} />
      </div>
      <SupplierStrip />
      <AccessLevels />
    </>
  );
}

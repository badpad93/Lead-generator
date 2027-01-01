import Image from "next/image";
import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import TrackedLink from "@/app/components/experience/TrackedLink";
import ServiceIcon from "@/app/components/experience/ServiceIcon";
import { getMarketplacePreviews } from "@/lib/discovery/previews";
import { categoryById, type CategoryId } from "@/lib/discovery/categories";
import type { LocationPreview, MarketplacePreviews } from "@/lib/discovery/previewShapes";

/**
 * Homepage marketplace discovery: a compact, real-data teaser of the live
 * marketplaces under the 10/10/10 offer. Location opportunities lead (the
 * largest marketplace), with equipment and the other programs beside them.
 */

const EVENT = "homepage_marketplace_click";

function countText(id: CategoryId, n: number): string | null {
  const label = categoryById(id).countLabel;
  return label && n > 0 ? label(n) : null;
}

function LocationRow({ p }: { p: LocationPreview }) {
  return (
    <li className="min-w-0">
      <TrackedLink
        href={`/requests/${p.id}`}
        event={EVENT}
        eventProps={{ category: "locations", kind: "listing" }}
        className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-4 py-3 ring-1 ring-white/10 transition-colors hover:bg-white/10"
        data-testid="home-location-preview"
      >
        <span className="min-w-0">
          <span className="block truncate font-semibold text-white">{p.title}</span>
          <span className="mt-0.5 block truncate text-sm text-navy-100">{p.machineTypes.join(" · ") || "Vending machines wanted"}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-navy-100">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          {p.state}
        </span>
      </TrackedLink>
    </li>
  );
}

function LocationsFeature({ pv }: { pv: MarketplacePreviews["locations"] }) {
  const c = categoryById("locations");
  const n = countText("locations", pv.count);
  return (
    <div className="col-span-2 flex min-w-0 flex-col rounded-3xl bg-navy p-6 text-white sm:p-8 lg:row-span-2" data-testid="home-marketplace-locations">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-green-primary/15 text-green-primary">
          <ServiceIcon slug={c.icon} className="h-5 w-5" />
        </span>
        {n && <span className="rounded-full bg-green-primary/15 px-3 py-1 text-sm font-semibold text-green-primary">{n}</span>}
      </div>
      <h3 className="mt-5 text-2xl font-bold sm:text-3xl">{c.title}</h3>
      <p className="mt-2 max-w-xl text-navy-100">{c.blurb}</p>
      {pv.items.length > 0 && (
        <ul className="mt-6 grid gap-2.5">
          {pv.items.slice(0, 3).map((p) => <LocationRow key={p.id} p={p} />)}
        </ul>
      )}
      <TrackedLink
        href={c.href}
        event={EVENT}
        eventProps={{ category: c.id }}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 self-start rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy transition-colors hover:bg-green-hover sm:mt-auto sm:w-auto"
      >
        {c.cta}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </TrackedLink>
    </div>
  );
}

function TileText({ id, count }: { id: CategoryId; count: number }) {
  const c = categoryById(id);
  const n = countText(id, count);
  return (
    <div className="flex flex-1 flex-col p-4 sm:p-5">
      <h3 className="text-base font-bold text-navy sm:text-lg">{c.title}</h3>
      <p className="mt-1 text-sm leading-snug text-gray-600">{n ?? c.blurb}</p>
      <span className="mt-auto pt-3 text-sm font-semibold text-green-dark">
        {c.cta}
        <ArrowRight className="ml-1 inline h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </div>
  );
}

const TILE =
  "group flex overflow-hidden rounded-3xl border border-gray-200 bg-white transition-shadow hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary";

/** One homepage entry for all equipment: smart coolers, machines and other products. */
function EquipmentTile() {
  return (
    <TrackedLink
      href="/smart-coolers"
      event={EVENT}
      eventProps={{ category: "smart-coolers" }}
      className={`${TILE} col-span-2 min-w-0 flex-col lg:col-span-1 lg:row-span-2`}
      data-testid="home-marketplace-equipment"
    >
      <div className="relative h-36 bg-navy-50 sm:h-48 lg:h-auto lg:min-h-48 lg:flex-1">
        <Image src="/images/marketing/marketplace-vending.svg" alt="" fill sizes="(min-width: 1024px) 30vw, 100vw" className="object-contain p-3" />
      </div>
      <div className="p-4 sm:p-5">
        <h3 className="break-words text-base font-bold text-navy sm:text-lg">AI Coolers, Machines, and Other Products</h3>
        <p className="mt-1 text-sm leading-snug text-gray-600">Equipment and products to start or grow your vending locations.</p>
        <span className="mt-3 block text-sm font-semibold text-green-dark">
          Browse Products
          <ArrowRight className="ml-1 inline h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </div>
    </TrackedLink>
  );
}

function CompactTile({ id, count }: { id: CategoryId; count: number }) {
  const c = categoryById(id);
  return (
    <TrackedLink
      href={c.href}
      event={EVENT}
      eventProps={{ category: id }}
      className={`${TILE} min-w-0 flex-row sm:flex-col`}
      data-testid={`home-marketplace-${id}`}
    >
      <span className="ml-4 mt-5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-dark sm:mx-5">
        <ServiceIcon slug={c.icon} className="h-5 w-5" />
      </span>
      <TileText id={id} count={count} />
    </TrackedLink>
  );
}

function Header() {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-wider text-green-dark">Marketplace</p>
        <h2 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Explore the Vending Marketplace</h2>
        <p className="mt-3 text-lg text-gray-600">A live look at what&apos;s on Vending Connector. Create a free account to see full details, prices and purchase options.</p>
      </div>
      <Link href="/explore" className="hidden items-center gap-1 font-semibold text-green-dark hover:underline md:inline-flex">
        Explore the full marketplace
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}

function Footer() {
  return (
    <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
      <TrackedLink
        href="/signup"
        event={EVENT}
        eventProps={{ category: "signup" }}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy px-6 py-3.5 font-semibold text-white transition-colors hover:bg-navy-800"
      >
        Create Your Free Account
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </TrackedLink>
      <Link href="/explore" className="inline-flex items-center justify-center gap-1 rounded-xl px-6 py-3.5 font-semibold text-navy ring-1 ring-gray-300 hover:bg-white md:hidden">
        Explore the full marketplace
      </Link>
    </div>
  );
}

export default async function HomeMarketplace() {
  const pv = await getMarketplacePreviews();
  return (
    <section id="marketplace" className="scroll-mt-20 border-t border-gray-100 bg-light" data-testid="home-marketplace">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
        <Header />
        <div className="mt-10 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-3">
          <LocationsFeature pv={pv.locations} />
          <EquipmentTile />
        </div>
        <div className="mt-4 grid gap-4 sm:mt-5 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
          <CompactTile id="vending-trader" count={pv.usedMachines.count} />
          <CompactTile id="routes" count={pv.routes.count} />
          <CompactTile id="coffee" count={0} />
          <CompactTile id="locators" count={pv.locatorOpportunities.count} />
        </div>
        <Footer />
      </div>
    </section>
  );
}

/** Shown while the previews load, so the offer above renders immediately. */
export function HomeMarketplaceSkeleton() {
  return (
    <section className="border-t border-gray-100 bg-light" aria-hidden="true">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
        <div className="h-10 w-80 max-w-full animate-pulse rounded-lg bg-gray-200" />
        <div className="mt-10 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-3">
          <div className="col-span-2 h-96 animate-pulse rounded-3xl bg-gray-200 lg:row-span-2" />
          <div className="col-span-2 h-72 animate-pulse rounded-3xl bg-gray-200 lg:col-span-1 lg:row-span-2 lg:h-auto" />
        </div>
      </div>
    </section>
  );
}

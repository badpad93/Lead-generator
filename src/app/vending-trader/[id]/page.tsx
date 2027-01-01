import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CreditCard, FileText, MapPin, Truck, Wrench } from "lucide-react";
import type { ReactNode } from "react";
import ListingCard from "@/app/components/trader/ListingCard";
import TraderWordmark from "@/app/components/trader/TraderWordmark";
import { CARD, OUTLINE } from "@/app/components/trader/styles";
import { privatePageMetadata } from "@/lib/seo/pageMetadata";
import { CONDITION_NOTE } from "@/lib/vendingTrader/conditions";
import { BROWSE_PATH, backToResults, listingHref, parseFilters } from "@/lib/vendingTrader/filters";
import { formatPrice, listedAgo, type TraderCard, type TraderDetail } from "@/lib/vendingTrader/listing";
import { getTraderListing, relatedListings } from "@/lib/vendingTrader/server/inventory";
import { requireTraderViewer } from "@/lib/vendingTrader/server/viewer";
import Gallery from "./Gallery";
import InquiryForm from "./InquiryForm";

/** S4-02A: one approved pre-owned machine (account required). */
// The title stays generic: listing details are not public metadata.
export const metadata: Metadata = privatePageMetadata("Used Machine Details");
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string | string[] }> };

const H2 = "text-lg font-bold text-navy";

function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <li className="flex gap-2.5 text-gray-700"><span className="mt-0.5 shrink-0 text-green-dark" aria-hidden="true">{icon}</span><span className="min-w-0">{children}</span></li>;
}

function Terms({ m }: { m: TraderDetail }) {
  return (
    <ul className="mt-5 space-y-2.5 text-sm">
      <Fact icon={<MapPin className="h-4 w-4" />}>{m.place}</Fact>
      <Fact icon={<Truck className="h-4 w-4" />}>{m.delivery ? "Seller offers delivery" : "Seller hasn't offered delivery"}</Fact>
      {m.install && <Fact icon={<Wrench className="h-4 w-4" />}>Seller offers installation</Fact>}
      {m.cardReader && <Fact icon={<CreditCard className="h-4 w-4" />}>Card reader included</Fact>}
    </ul>
  );
}

function Summary({ m }: { m: TraderDetail }) {
  const age = listedAgo(m.listedAt);
  return (
    <section className={`${CARD} p-5 sm:p-6`} aria-label="Summary" data-testid="trader-summary">
      <p className="text-sm font-semibold text-green-dark">{m.category}</p>
      <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-navy">{m.title}</h1>
      {m.makeModel && m.makeModel !== m.title && <p className="mt-1 break-words text-gray-600">{m.makeModel}</p>}
      <p className="mt-4 text-3xl font-bold text-navy">{formatPrice(m.price)}</p>
      <p className="text-sm text-gray-500">{m.price === null ? "The seller hasn't set a price." : "Seller's asking price"}</p>
      <Terms m={m} />
      {m.condition && (
        <div className="mt-5 rounded-xl bg-navy-50 p-4 text-sm">
          <p className="font-semibold text-navy">Condition: {m.condition.label}</p>
          <p className="mt-1 text-gray-700">{m.condition.meaning}</p>
          <p className="mt-2 text-gray-600">{CONDITION_NOTE}</p>
        </div>
      )}
      <div className="mt-5"><InquiryForm listingId={m.id} /></div>
      {age && <p className="mt-4 text-sm text-gray-500">{age}</p>}
    </section>
  );
}

function Specs({ m }: { m: TraderDetail }) {
  return (
    <section className={`${CARD} p-5 sm:p-6`} aria-labelledby="specs-title">
      <h2 id="specs-title" className={H2}>Specifications</h2>
      <dl className="mt-4 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
        {m.specs.map((s) => (
          <div key={s.label} className="flex justify-between gap-4 border-b border-gray-100 py-2.5 text-sm">
            <dt className="text-gray-600">{s.label}</dt>
            <dd className="min-w-0 break-words text-right font-medium text-navy">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Description({ m }: { m: TraderDetail }) {
  return (
    <section className={`${CARD} p-5 sm:p-6`} aria-labelledby="description-title">
      <h2 id="description-title" className={H2}>Seller&apos;s description</h2>
      <p className="mt-1 text-sm text-gray-500">Written by the seller.</p>
      <p className="mt-3 whitespace-pre-line break-words leading-relaxed text-gray-700">{m.description ?? "The seller hasn't added a description. Ask a question to find out more."}</p>
      {m.documents.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {m.documents.map((url, i) => (
            <li key={url}><a href={url} target="_blank" rel="noopener noreferrer" className={`${OUTLINE} text-sm`}><FileText className="h-4 w-4" aria-hidden="true" />Seller document {i + 1} (PDF)</a></li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Delivery({ m }: { m: TraderDetail }) {
  return (
    <section className={`${CARD} p-5 sm:p-6`} aria-labelledby="delivery-title">
      <h2 id="delivery-title" className={H2}>Pickup and delivery</h2>
      <p className="mt-3 text-gray-700">
        {m.delivery ? "The seller says they can deliver this machine." : "The seller hasn't offered delivery, so plan to pick it up or arrange transport."} It&apos;s in {m.place === "Nationwide" ? "a location the seller will confirm" : m.place}.
        {m.deliveryFee !== null && ` The seller lists a delivery fee of ${formatPrice(m.deliveryFee)}.`}
      </p>
      <p className="mt-2 text-sm text-gray-600">This information comes from the seller. Vending Connector doesn&apos;t arrange shipping for used machines. Ask about timing, access and cost before you commit.</p>
    </section>
  );
}

function Related({ items }: { items: TraderCard[] }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-12" aria-labelledby="related-title" data-testid="trader-related">
      <h2 id="related-title" className="text-xl font-bold text-navy">Similar used machines</h2>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
        {items.map((i) => <li key={i.id} className="min-w-0"><ListingCard item={i} /></li>)}
      </ul>
    </section>
  );
}

export default async function TraderListingPage({ params, searchParams }: Props) {
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const back = backToResults(from);
  await requireTraderViewer(listingHref(encodeURIComponent(id), parseFilters(Object.fromEntries(new URLSearchParams(back.split("?")[1] ?? "")))));
  const m = await getTraderListing(id);
  if (!m) notFound();
  const related = await relatedListings(m);
  return (
    <div className="bg-light">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <Link href="/vending-trader" aria-label="Vending Trader home" className="inline-flex min-h-11 items-center"><TraderWordmark className="text-lg" /></Link>
          <Link href={back} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-green-dark hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />{back === BROWSE_PATH ? "All used machines" : "Back to results"}
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8">
          <Gallery images={m.images} title={m.title} />
          <div className="lg:sticky lg:top-20 lg:row-span-2"><Summary m={m} /></div>
          <div className="min-w-0 space-y-6">
            <Description m={m} />
            <Specs m={m} />
            <Delivery m={m} />
            <Link href="/vending-trader" className={`${OUTLINE} w-full sm:w-auto`}>Return to Vending Trader</Link>
          </div>
        </div>
        <Related items={related} />
      </div>
    </div>
  );
}

import Link from "next/link";
import { ArrowRight, ChevronDown, Search, ShieldCheck } from "lucide-react";
import TrackedLink from "@/app/components/experience/TrackedLink";
import MarketplaceEmpty from "@/app/components/experience/MarketplaceEmpty";
import { UsedMachineCard } from "@/app/components/discovery/PreviewCards";
import SearchForm from "@/app/components/trader/SearchForm";
import TraderArt from "@/app/components/trader/TraderArt";
import TraderWordmark from "@/app/components/trader/TraderWordmark";
import { CategoryField, StateField } from "@/app/components/trader/FilterFields";
import { CARD, FIELD, FIELD_LABEL, NAVY, ON_DARK, OUTLINE, PRIMARY } from "@/app/components/trader/styles";
import type { MarketplacePreviews } from "@/lib/discovery/previewShapes";
import { TRADER_CATEGORIES, type TraderCategory } from "@/lib/vendingTrader/categories";
import { BUYER_STEPS, FAQS, SELLER_STEPS, TRADER, type Step } from "@/lib/vendingTrader/copy";
import { BROWSE_PATH, NO_FILTERS, browseHref } from "@/lib/vendingTrader/filters";
import type { CategoryCounts } from "@/lib/vendingTrader/server/inventory";

/** S4-02A: the public Vending Trader landing page, section by section. */

const EVENT = "vending_trader_click";
const WRAP = "mx-auto max-w-7xl px-4 sm:px-6 lg:px-8";
const H2 = "text-2xl font-bold tracking-tight text-navy sm:text-3xl";

export function Hero() {
  return (
    <section className="bg-navy text-white" data-testid="trader-hero">
      <div className={`${WRAP} grid items-center gap-8 pb-24 pt-10 sm:pt-14 lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:pb-28 lg:pt-20`}>
        <div className="min-w-0">
          <TraderWordmark tone="dark" endorsed className="text-xl sm:text-2xl" />
          <p className="mt-8 text-sm font-semibold text-green-primary sm:text-base">{TRADER.tagline}</p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">{TRADER.headline}</h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-navy-100 sm:text-lg">{TRADER.lead}</p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <TrackedLink href={BROWSE_PATH} event={EVENT} eventProps={{ action: "browse", place: "hero" }} className={PRIMARY}>
              Browse Used Machines
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </TrackedLink>
            <TrackedLink href="/vending-trader/sell" event={EVENT} eventProps={{ action: "sell", place: "hero" }} className={ON_DARK}>
              Sell Your Machine
            </TrackedLink>
          </div>
        </div>
        <TraderArt className="hidden h-auto w-full max-w-lg justify-self-end sm:block" />
      </div>
    </section>
  );
}

export function LandingSearch() {
  return (
    <section className={`${WRAP} relative -mt-14`} aria-label="Find a machine">
      <SearchForm label="Search used machines" testId="trader-search" className={`${CARD} grid gap-4 p-4 shadow-lg sm:grid-cols-2 sm:p-6 lg:grid-cols-[2fr_1.3fr_1fr_auto] lg:items-end`}>
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="landing-q" className={FIELD_LABEL}>Keyword</label>
          <input id="landing-q" name="q" type="search" maxLength={80} placeholder="Make, model or machine type" className={FIELD} />
        </div>
        <CategoryField scope="landing" filters={NO_FILTERS} />
        <StateField scope="landing" filters={NO_FILTERS} />
        <button type="submit" className={`${NAVY} w-full sm:col-span-2 lg:col-span-1`}>
          <Search className="h-4 w-4" aria-hidden="true" />
          Search
        </button>
      </SearchForm>
    </section>
  );
}

function CategoryCard({ c, count }: { c: TraderCategory; count: number | undefined }) {
  return (
    <TrackedLink
      href={browseHref({ ...NO_FILTERS, category: c.id })}
      event={EVENT}
      eventProps={{ action: "category", category: c.id }}
      className={`${CARD} group flex h-full items-center justify-between gap-3 p-4 transition-colors hover:border-green-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary`}
      data-testid={`trader-category-${c.id}`}
    >
      <span className="min-w-0">
        <span className="block font-semibold text-navy">{c.title}</span>
        <span className="mt-0.5 block text-sm text-gray-600">{c.blurb}</span>
        {count ? <span className="mt-1 block text-sm font-semibold text-green-dark">{count} available</span> : null}
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:text-green-dark" aria-hidden="true" />
    </TrackedLink>
  );
}

export function Categories({ counts }: { counts: CategoryCounts }) {
  return (
    <section id="categories" className={`${WRAP} scroll-mt-16 py-14 sm:py-16`} aria-labelledby="categories-title" data-testid="trader-categories">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="categories-title" className={H2}>Browse by category</h2>
        <Link href={BROWSE_PATH} className="inline-flex min-h-11 items-center gap-1 font-semibold text-green-dark hover:underline">
          All Equipment <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TRADER_CATEGORIES.map((c) => <li key={c.id}><CategoryCard c={c} count={counts[c.id]} /></li>)}
      </ul>
    </section>
  );
}

export function TraderEmpty() {
  return (
    <MarketplaceEmpty
      testId="trader-empty"
      title="Have a vending machine to sell?"
      body="Help grow the Vending Trader marketplace by listing your pre-owned equipment."
      actions={[{ label: "Sell Your Machine", href: "/vending-trader/sell" }, { label: "Explore New Machines", href: "/explore#machines" }]}
    />
  );
}

export function Available({ used }: { used: MarketplacePreviews["usedMachines"] }) {
  return (
    <section className="border-y border-gray-100 bg-white" aria-labelledby="available-title" data-testid="trader-available">
      <div className={`${WRAP} py-14 sm:py-16`}>
        <h2 id="available-title" className={H2}>Available equipment</h2>
        {used.items.length === 0 ? (
          <div className="mt-6"><TraderEmpty /></div>
        ) : (
          <>
            <p className="mt-2 text-gray-600">The latest pre-owned machines approved for Vending Trader.</p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {used.items.map((p) => <li key={p.id} className="min-w-0"><UsedMachineCard p={p} event={EVENT} /></li>)}
            </ul>
            <Link href={BROWSE_PATH} className={`${NAVY} mt-8 w-full sm:w-auto`}>
              Browse Used Machines <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

export function Steps({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className="space-y-5">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-4">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-50 text-sm font-bold text-green-dark" aria-hidden="true">{i + 1}</span>
          <div>
            <h4 className="font-semibold text-navy">{s.title}</h4>
            <p className="mt-0.5 text-sm text-gray-600">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function HowItWorks() {
  return (
    <section id="how-it-works" className={`${WRAP} scroll-mt-20 py-14 sm:py-16`} aria-labelledby="how-title">
      <h2 id="how-title" className={H2}>How Vending Trader works</h2>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        {[{ title: "For buyers", steps: BUYER_STEPS }, { title: "For sellers", steps: SELLER_STEPS }].map((g) => (
          <div key={g.title} className={`${CARD} p-5 sm:p-7`}>
            <h3 className="mb-5 text-lg font-bold text-navy">{g.title}</h3>
            <Steps steps={g.steps} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function SellBand() {
  return (
    <section className="bg-navy text-white" aria-labelledby="sell-title" data-testid="trader-sell-band">
      <div className={`${WRAP} flex flex-col gap-6 py-12 sm:py-14 lg:flex-row lg:items-center lg:justify-between`}>
        <div className="max-w-2xl">
          <h2 id="sell-title" className="text-2xl font-bold tracking-tight sm:text-3xl">Have a machine you&apos;re ready to sell?</h2>
          <p className="mt-2 text-navy-100">Reach vending operators and equipment buyers looking for their next machine.</p>
          <p className="mt-4 flex gap-2 text-sm text-navy-100">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-green-primary" aria-hidden="true" />
            Our team reviews every listing. Yours appears on Vending Trader once it&apos;s approved.
          </p>
        </div>
        <TrackedLink href="/vending-trader/sell" event={EVENT} eventProps={{ action: "sell", place: "band" }} className={`${PRIMARY} shrink-0`}>
          List Your Machine <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </TrackedLink>
      </div>
    </section>
  );
}

export function NewEquipment() {
  return (
    <section className={`${WRAP} py-12`} aria-labelledby="new-title" data-testid="trader-new-equipment">
      <div className={`${CARD} flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7`}>
        <div>
          <h2 id="new-title" className="text-xl font-bold text-navy">Looking for new equipment?</h2>
          <p className="mt-1 text-gray-600">New machines and AI smart coolers are sold separately on Vending Connector.</p>
        </div>
        <Link href="/explore#machines" className={`${OUTLINE} shrink-0`}>Shop New Machines</Link>
      </div>
    </section>
  );
}

export function FaqSection() {
  return (
    <section className={`${WRAP} pb-16`} aria-labelledby="faq-title" data-testid="trader-faq">
      <h2 id="faq-title" className={H2}>Common questions</h2>
      <div className={`${CARD} mt-6 divide-y divide-gray-100`}>
        {FAQS.map((f) => (
          <details key={f.q} className="group px-5 sm:px-6">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold text-navy [&::-webkit-details-marker]:hidden">
              <h3>{f.q}</h3>
              <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="max-w-3xl pb-5 text-gray-600">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { SERVICES, type Service } from "@/lib/experience/services";
import { HomepageEvents } from "@/lib/analytics";
import TrackedLink from "@/app/components/experience/TrackedLink";
import ServiceIcon from "@/app/components/experience/ServiceIcon";
import SignedInRedirect from "@/app/components/experience/SignedInRedirect";
import HeroVideo from "@/app/components/experience/HeroVideo";
import QuickPaths from "@/app/components/homepage/QuickPaths";
import { HERO_POSTER } from "@/lib/media/heroVideo";
import { TEN_TEN_TEN } from "@/lib/experience/offers";
import { CONSULTATION_LABEL } from "@/lib/experience/consultation";
import HomeMarketplace, { HomeMarketplaceSkeleton } from "@/app/components/discovery/HomeMarketplace";
import { AUDIENCES as GROUPS, GETTING_STARTED as STEPS } from "@/lib/experience/useCases";

/**
 * Public homepage. It leads with the 10/10/10 offer and a direct link to
 * the SBA financing application, then helps a visitor find what else they
 * came for, previews the live marketplaces and invites a free account. Offer wording lives in
 * src/lib/experience/offers.ts; there are no statistics or testimonials.
 * S4-01D: an "I want to…" bar above the hero names every journey up front.
 */

const CTA_STYLES = {
  solid: "bg-green-primary text-navy shadow-sm hover:bg-green-hover",
  outline: "border border-white/30 text-white hover:bg-white/10",
};

function PrimaryCta({ label = "Create Your Free Account", event, variant = "solid" }: { label?: string; event: string; variant?: keyof typeof CTA_STYLES }) {
  return (
    <TrackedLink
      href="/signup"
      event={event}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary ${CTA_STYLES[variant]}`}
    >
      {label}
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </TrackedLink>
  );
}

/** The financing link with its subtitle on the navy background below it.
 * Pass showDisclaimer where the section does not already show it. */
function ApplyCta({ event, showDisclaimer = false }: { event: string; showDisclaimer?: boolean }) {
  const subtitleId = `${event}-subtitle`;
  const contextId = `${event}-context`;
  return (
    <div className="flex flex-col gap-2">
      <TrackedLink
        href={TEN_TEN_TEN.applyHref}
        event={event}
        data-testid="home-apply-financing"
        aria-describedby={`${subtitleId} ${contextId}`}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-5 py-4 text-center text-lg font-bold text-navy shadow-lg shadow-green-primary/20 transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary sm:px-7"
      >
        {TEN_TEN_TEN.applyLabel}
        <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
      </TrackedLink>
      <div className="max-w-xs self-center text-center text-white">
        <p id={subtitleId} className="text-sm font-semibold">{TEN_TEN_TEN.applySubtitle}</p>
        <p id={contextId} className="text-xs">{TEN_TEN_TEN.applySubtitleContext}</p>
        {showDisclaimer && <p className="mt-1 text-xs">{TEN_TEN_TEN.disclaimer}</p>}
      </div>
    </div>
  );
}

function OfferTerms() {
  return (
    <ul className="flex flex-wrap gap-2" data-testid="home-offer-terms">
      {[...TEN_TEN_TEN.terms, "SBA financing"].map((t) => (
        <li key={t} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-base font-semibold text-white ring-1 ring-white/20">
          <Check className="h-4 w-4 text-green-primary" aria-hidden="true" />
          {t}
        </li>
      ))}
    </ul>
  );
}

/** The smart-cooler clip beside the offer (decorative: muted, looping, no
 * sound). The poster paints first; HeroVideo loads the clip near the viewport. */
function HeroMedia() {
  return (
    <div className="relative aspect-video overflow-hidden rounded-3xl bg-gradient-to-br from-gray-900 via-black-primary to-gray-950 shadow-2xl ring-1 ring-white/10" data-testid="home-hero-video">
      <Image src={HERO_POSTER} alt="" fill priority sizes="(min-width: 1024px) 45vw, 100vw" className="object-cover" />
      <HeroVideo className="h-full w-full object-cover" />
    </div>
  );
}

function Hero({ consultationUrl }: { consultationUrl: string }) {
  return (
    <section className="bg-navy text-white" data-testid="home-offer">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:px-8">
        <div>
          <p className="inline-flex rounded-full bg-green-primary px-3 py-1 text-sm font-bold uppercase tracking-wider text-navy">{TEN_TEN_TEN.name}</p>
          <h1 className="mt-5 text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl">
            10 machines. 10 locations. <span className="text-green-primary">10-year financing.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-navy-100 sm:text-xl">
            Go from a starter route to a real vending business, financed with an SBA loan and run through one platform.
          </p>
          <div className="mt-6">
            <OfferTerms />
          </div>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
            <ApplyCta event="homepage_sba_apply_click" />
            <TrackedLink
              href={consultationUrl}
              event={HomepageEvents.consultation}
              prefetch={false}
              referrerPolicy="no-referrer"
              data-testid="home-consultation"
              className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-green-primary px-5 py-3.5 text-center text-base font-bold text-white transition-colors hover:bg-green-primary hover:text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary"
            >
              {CONSULTATION_LABEL}
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </TrackedLink>
            <TrackedLink
              href="/signup"
              event={HomepageEvents.getStarted}
              className="inline-flex items-center justify-center rounded-xl border border-white/30 px-6 py-4 text-base font-semibold text-white transition-colors hover:bg-white/10"
            >
              Create Your Free Account
            </TrackedLink>
          </div>
          <p className="mt-5 text-sm text-navy-100">
            {TEN_TEN_TEN.disclaimer}{" "}
            <Link href="/login" className="font-semibold text-white underline underline-offset-4 hover:text-green-primary">
              Already have an account? Sign in
            </Link>
          </p>
        </div>
        <HeroMedia />
      </div>
    </section>
  );
}

type Row = Pick<Service, "slug" | "title" | "summary"> & { href: string };

/** The homepage shows both equipment services as one row. */
const EQUIPMENT_ROW: Row = {
  slug: "equipment",
  href: "/smart-coolers",
  title: "AI Coolers, Machines, and Other Products",
  summary: "Smart coolers, vending machines and other products for your locations.",
};

function serviceRows(audience: Service["audience"]): Row[] {
  return SERVICES.filter((s) => s.audience === audience).flatMap((s) => {
    // The combined row takes the first equipment service's position.
    if (s.slug === "ai-vending") return [EQUIPMENT_ROW];
    if (s.slug === "equipment") return [];
    return [{ slug: s.slug, href: `/services/${s.slug}`, title: s.title, summary: s.summary }];
  });
}

function ServiceRow({ s }: { s: Row }) {
  return (
    <li>
      <Link
        href={s.href}
        className="group flex items-start gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-navy-50"
      >
        <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-50 text-green-dark">
          <ServiceIcon slug={s.slug} className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1 font-semibold text-navy">
            {s.title}
            <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
          </span>
          <span className="mt-0.5 block text-sm leading-snug text-gray-600">{s.summary}</span>
        </span>
      </Link>
    </li>
  );
}

function Services() {
  return (
    <section id="explore" className="scroll-mt-20 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
        <h2 className="text-3xl font-bold tracking-tight text-navy sm:text-4xl">What would you like to do?</h2>
        <div className="mt-10 grid gap-10 lg:grid-cols-3">
          {GROUPS.map((g) => (
            <div key={g.id}>
              <h3 className="text-lg font-bold text-navy">{g.title}</h3>
              <p className="mt-1 text-sm text-gray-600">{g.lead}</p>
              <Link href={g.hub.href} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-green-dark hover:underline" data-testid={`home-hub-${g.id}`}>
                {g.hub.label}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <ul className="mt-4 -mx-3 space-y-1">
                {serviceRows(g.id).map((s) => (
                  <ServiceRow key={s.slug} s={s} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="border-t border-gray-100 bg-light">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20 lg:px-8">
        <h2 className="text-3xl font-bold tracking-tight text-navy">Up and running in a minute</h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">{i + 1}</span>
              <div>
                <h3 className="font-semibold text-navy">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function ClosingCta() {
  return (
    <section className="bg-navy" data-testid="home-closing">
      <div className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div>
          <h2 className="text-2xl font-bold text-white sm:text-3xl">Start your 10/10/10 business.</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-navy-100">
            {[...TEN_TEN_TEN.terms, "10-year SBA financing"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="h-4 w-4 text-green-primary" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap">
          <ApplyCta event="homepage_closing_sba_apply_click" showDisclaimer />
          <PrimaryCta event="homepage_closing_cta_click" variant="outline" />
        </div>
      </div>
    </section>
  );
}

export default function HomePage({ consultationUrl }: { consultationUrl: string }) {
  return (
    <>
      <SignedInRedirect />
      <QuickPaths />
      <Hero consultationUrl={consultationUrl} />
      <Services />
      <Suspense fallback={<HomeMarketplaceSkeleton />}>
        <HomeMarketplace />
      </Suspense>
      <HowItWorks />
      <ClosingCta />
    </>
  );
}

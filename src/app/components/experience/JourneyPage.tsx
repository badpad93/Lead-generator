import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import TrackedLink from "@/app/components/experience/TrackedLink";
import ServiceIcon from "@/app/components/experience/ServiceIcon";
import GuestOnly from "@/app/components/discovery/GuestOnly";
import { JOURNEYS, JOURNEY_LIST, type Journey, type JourneyOption, type JourneySection, type JourneySlug } from "@/lib/experience/journeys";
import { signupHref } from "@/lib/experience/returnPath";
import { socialMetadata } from "@/lib/experience/socialMetadata";

/**
 * Shared layout for the three customer journeys (Get Locations, Get Vending,
 * Become a Locator). Each option links to the existing page that does the
 * work; pages behind sign-in show signed-out visitors the sign-up prompt.
 */

export function journeyMetadata(slug: JourneySlug): Metadata {
  const j = JOURNEYS[slug];
  return {
    title: j.metaTitle,
    description: j.metaDescription,
    alternates: { canonical: `/${slug}` },
    ...socialMetadata({ title: `${j.metaTitle} | Vending Connector`, description: j.metaDescription, path: `/${slug}` }),
  };
}

function OptionCard({ o, slug }: { o: JourneyOption; slug: JourneySlug }) {
  return (
    <li className="flex flex-col rounded-2xl border border-gray-200 bg-white p-6" data-testid={`journey-option-${o.id}`}>
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-green-50 text-green-dark">
        <ServiceIcon slug={o.icon} className="h-5 w-5" />
      </span>
      <h3 className="mt-4 text-xl font-bold text-navy">{o.title}</h3>
      <p className="mt-2 text-gray-600">{o.description}</p>
      <ul className="mt-4 space-y-2">
        {o.points.map((p) => (
          <li key={p} className="flex gap-2 text-sm text-navy">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-primary" aria-hidden="true" />
            {p}
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-6">
        <TrackedLink
          href={o.cta.href}
          event="journey_option_click"
          eventProps={{ journey: slug, option: o.id }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 font-semibold text-white transition-colors hover:bg-navy-800"
        >
          {o.cta.label}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </TrackedLink>
        {o.guestPreview && (
          <GuestOnly>
            <p className="mt-3">
              <TrackedLink
                href={o.guestPreview.href}
                event="journey_option_click"
                eventProps={{ journey: slug, option: `${o.id}_preview` }}
                className="rounded-sm text-sm font-medium text-green-dark underline underline-offset-4 hover:text-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-dark"
              >
                {o.guestPreview.label}
              </TrackedLink>
            </p>
          </GuestOnly>
        )}
      </div>
    </li>
  );
}

function Section({ s }: { s: JourneySection }) {
  const List = s.ordered ? "ol" : "ul";
  return (
    <div data-testid={`journey-section-${s.id}`}>
      <h2 className="text-xl font-bold text-navy">{s.title}</h2>
      <List className="mt-4 space-y-3">
        {s.items.map((item, i) => (
          <li key={item} className="flex gap-3 text-gray-700">
            {s.ordered ? (
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">{i + 1}</span>
            ) : (
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-green-primary" aria-hidden="true" />
            )}
            <span className={s.ordered ? "pt-0.5" : ""}>{item}</span>
          </li>
        ))}
      </List>
    </div>
  );
}

function OtherJourneys({ current }: { current: JourneySlug }) {
  return (
    <nav aria-label="Other journeys" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {JOURNEY_LIST.filter((j) => j.slug !== current).map((j) => (
        <Link key={j.slug} href={`/${j.slug}`} className="inline-flex items-center gap-1 font-semibold text-green-dark hover:underline">
          {j.title}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}

export default function JourneyPage({ slug }: { slug: JourneySlug }) {
  const j: Journey = JOURNEYS[slug];
  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20 lg:px-8">
          <p className="text-sm font-semibold uppercase tracking-wider text-green-primary">{j.eyebrow}</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">{j.title}</h1>
          <p className="mt-4 max-w-2xl text-lg text-navy-100">{j.lead}</p>
          <GuestOnly>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <TrackedLink
                href={signupHref(j.signup.intent, j.signup.next)}
                event="journey_signup_click"
                eventProps={{ journey: slug }}
                data-testid="journey-signup"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy transition-colors hover:bg-green-hover"
              >
                {j.signup.label}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </TrackedLink>
              <span className="text-sm text-navy-100">Free. Takes about a minute.</span>
            </div>
          </GuestOnly>
        </div>
      </section>
      <section className="bg-light">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-16 lg:px-8">
          <h2 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">{j.optionsTitle}</h2>
          <ul className={`mt-8 grid gap-5 ${j.options.length > 2 ? "md:grid-cols-2" : "md:grid-cols-2 lg:max-w-4xl"}`}>
            {j.options.map((o) => <OptionCard key={o.id} o={o} slug={slug} />)}
          </ul>
        </div>
      </section>
      <section className="bg-white">
        <div className={`mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:py-16 lg:px-8 ${j.sections.length > 1 ? "md:grid-cols-2" : ""}`}>
          {j.sections.map((s) => <Section key={s.id} s={s} />)}
        </div>
      </section>
      <section className="border-t border-gray-100 bg-light">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <OtherJourneys current={slug} />
          <Link href="/how-it-works" className="text-sm font-medium text-navy hover:underline">
            See how everything works
          </Link>
        </div>
      </section>
    </>
  );
}

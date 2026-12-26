import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { SERVICES, type Service } from "@/lib/experience/services";
import { HomepageEvents } from "@/lib/analytics";
import TrackedLink from "@/app/components/experience/TrackedLink";
import ServiceIcon from "@/app/components/experience/ServiceIcon";
import SignedInRedirect from "@/app/components/experience/SignedInRedirect";

/**
 * Public homepage. One job: help a visitor find what they came for and
 * create a free account. Every statement describes something the platform
 * does today; there are no statistics, testimonials, partners or prices.
 */

const GROUPS: Array<{ id: Service["audience"]; title: string; lead: string }> = [
  { id: "operators", title: "Run a vending business", lead: "Equipment, money, locations and new revenue, in one account." },
  { id: "businesses", title: "Bring vending to your business", lead: "Vending machines and coffee for your location or workplace." },
  { id: "partners", title: "Partner with Vending Connector", lead: "Earn by finding locations or supplying equipment." },
];

const STEPS = [
  { title: "Create your free account", body: "Your name, email and a password. That's it." },
  { title: "Tell us what you need", body: "Pick what brings you here. You can choose more than one." },
  { title: "Get a home built around it", body: "See only what's relevant to you, with the next step always clear." },
];

function PrimaryCta({ label = "Create Your Free Account", event }: { label?: string; event: string }) {
  return (
    <TrackedLink
      href="/signup"
      event={event}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 text-base font-semibold text-navy shadow-sm transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary"
    >
      {label}
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </TrackedLink>
  );
}

function Hero() {
  return (
    <section className="bg-navy text-white">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-2 lg:px-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-green-primary">The vending marketplace</p>
          <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Everything your vending business needs. One account.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-navy-100">
            Equipment, financing, locations and coffee programs for operators, plus vending and coffee service for the businesses they serve.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <PrimaryCta event={HomepageEvents.getStarted} />
            <TrackedLink
              href="#explore"
              event="homepage_explore_click"
              className="inline-flex items-center justify-center rounded-xl border border-white/30 px-6 py-3.5 text-base font-semibold text-white transition-colors hover:bg-white/10"
            >
              Explore Vending Connector
            </TrackedLink>
          </div>
          <p className="mt-5 text-sm text-navy-100">
            Free account. No credit card required.{" "}
            <Link href="/login" className="font-semibold text-white underline underline-offset-4 hover:text-green-primary">
              Already have an account? Sign in
            </Link>
          </p>
        </div>
        <div className="relative overflow-hidden rounded-2xl ring-1 ring-white/10">
          <Image
            src="/videos/smart-coolers-hero-poster.jpg"
            alt="A customer paying at a smart cooler with a phone"
            width={1920}
            height={1080}
            priority
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="h-auto w-full object-cover"
          />
        </div>
      </div>
    </section>
  );
}

function ServiceRow({ s }: { s: Service }) {
  return (
    <li>
      <Link
        href={`/services/${s.slug}`}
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
              <ul className="mt-4 -mx-3 space-y-1">
                {SERVICES.filter((s) => s.audience === g.id).map((s) => (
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
    <section className="bg-navy">
      <div className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div>
          <h2 className="text-2xl font-bold text-white sm:text-3xl">Ready when you are.</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-navy-100">
            {["Free to join", "No credit card", "One account for everything"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="h-4 w-4 text-green-primary" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <PrimaryCta event="homepage_closing_cta_click" />
          <Link href="/login" className="px-2 text-sm font-semibold text-white underline underline-offset-4 hover:text-green-primary">
            Sign in
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <SignedInRedirect />
      <Hero />
      <Services />
      <HowItWorks />
      <ClosingCta />
    </>
  );
}

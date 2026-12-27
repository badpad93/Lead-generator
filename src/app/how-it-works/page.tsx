import Link from "next/link";
import { ArrowRight, Check, Info } from "lucide-react";
import { AUDIENCES, GETTING_STARTED, HOW_IT_WORKS_FAQ, casesForAudience, type UseCase } from "@/lib/experience/useCases";
import { TEN_TEN_TEN } from "@/lib/experience/offers";
import ServiceIcon from "@/app/components/experience/ServiceIcon";
import TrackedLink from "@/app/components/experience/TrackedLink";
import StartLink from "./StartLink";

/**
 * Public reference for every way to use Vending Connector: who each use
 * case is for, the steps as the product runs them, what the team reviews,
 * and a link to start. Content lives in src/lib/experience/useCases.ts.
 */

function Hero() {
  return (
    <section className="bg-navy text-white">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20 lg:px-8">
        <p className="text-sm font-semibold uppercase tracking-wider text-green-primary">How it works</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Every way to use Vending Connector</h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-navy-100">
          Find what you came for, see exactly how it works, and start when you&apos;re ready. Look around freely: you only need a free account to get going.
        </p>
        <nav aria-label="Use cases" className="mt-10 grid gap-6 md:grid-cols-3">
          {AUDIENCES.map((a) => (
            <div key={a.id}>
              <a href={`#${a.id}`} className="text-sm font-semibold uppercase tracking-wider text-navy-100 hover:text-white">{a.title}</a>
              <ul className="mt-3 flex flex-wrap gap-2">
                {casesForAudience(a.id).map((u) => (
                  <li key={u.id}>
                    <a
                      href={`#${u.id}`}
                      className={`inline-flex rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition-colors ${u.featured ? "bg-green-primary text-navy ring-green-primary hover:bg-green-hover" : "text-white ring-white/25 hover:bg-white/10"}`}
                    >
                      {u.short}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </section>
  );
}

function GettingStarted() {
  return (
    <section className="border-b border-gray-100 bg-light">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <h2 className="text-2xl font-bold tracking-tight text-navy">Getting started is the same for everyone</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {GETTING_STARTED.map((step, i) => (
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

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="mt-3 space-y-3">
      {steps.map((step, i) => (
        <li key={step} className="flex gap-3 text-gray-700">
          <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-green-50 text-xs font-bold text-green-dark">{i + 1}</span>
          <span className="leading-relaxed">{step}</span>
        </li>
      ))}
    </ol>
  );
}

function Notes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <div>
      <h4 className="text-sm font-semibold uppercase tracking-wider text-gray-500">Good to know</h4>
      <ul className="mt-3 space-y-2">
        {notes.map((n) => (
          <li key={n} className="flex gap-2 text-sm leading-relaxed text-gray-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
            {n}
          </li>
        ))}
      </ul>
    </div>
  );
}

function StartAction({ u, arrowClassName = "h-4 w-4" }: { u: UseCase; arrowClassName?: string }) {
  return (
    <StartLink
      id={u.id}
      href={u.start.href}
      isPublic={u.start.public}
      service={u.service}
      className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-5 py-3 font-semibold text-navy transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary"
    >
      {u.start.label}
      <ArrowRight className={arrowClassName} aria-hidden="true" />
    </StartLink>
  );
}

/** The 10/10/10 card's link and subtitle. StartLink does not forward ARIA
 * attributes, so a named group carries the description. The card's notes,
 * just above, show the lender disclaimer. */
function TenTenTenStart({ u }: { u: UseCase }) {
  return (
    <div role="group" aria-label={u.start.label} aria-describedby="ten-ten-ten-subtitle ten-ten-ten-context" className="flex flex-col items-start gap-2">
      <StartAction u={u} arrowClassName="h-4 w-4 shrink-0" />
      <div className="text-navy">
        <p id="ten-ten-ten-subtitle" className="text-sm font-semibold">{TEN_TEN_TEN.applySubtitle}</p>
        <p id="ten-ten-ten-context" className="text-xs">{TEN_TEN_TEN.applySubtitleContext}</p>
      </div>
    </div>
  );
}

function Actions({ u }: { u: UseCase }) {
  return (
    <div className="flex flex-col items-start gap-3">
      {u.id === "ten-ten-ten" ? <TenTenTenStart u={u} /> : <StartAction u={u} />}
      {!u.start.public && <p className="text-xs text-gray-500">Free account required.</p>}
      {u.service && (
        <Link href={`/services/${u.service}`} className="text-sm font-semibold text-green-dark hover:underline">More about this service</Link>
      )}
    </div>
  );
}

function UseCaseCard({ u }: { u: UseCase }) {
  const frame = u.featured ? "border-green-primary ring-2 ring-green-primary/30" : "border-gray-200";
  return (
    <article id={u.id} data-testid="use-case" className={`scroll-mt-24 rounded-2xl border bg-white p-6 shadow-sm sm:p-8 ${frame}`}>
      {u.featured && <p className="mb-4 inline-flex rounded-full bg-green-primary px-3 py-1 text-xs font-bold uppercase tracking-wider text-navy">Featured program</p>}
      <div className="flex items-start gap-4">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-dark">
          <ServiceIcon slug={u.id} className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-xl font-bold text-navy">{u.title}</h3>
          <p className="mt-1 text-sm font-medium text-gray-500">For {u.who.charAt(0).toLowerCase() + u.who.slice(1)}</p>
        </div>
      </div>
      <p className="mt-4 text-gray-700">{u.description}</p>
      <div className="mt-6 grid gap-8 lg:grid-cols-[3fr_2fr]">
        <div>
          <h4 className="text-sm font-semibold uppercase tracking-wider text-gray-500">How it works</h4>
          <Steps steps={u.steps} />
        </div>
        <div className="space-y-6">
          <Notes notes={u.notes} />
          <Actions u={u} />
        </div>
      </div>
    </article>
  );
}

function AudienceSection({ id, title, lead, hub, alt }: { id: UseCase["audience"]; title: string; lead: string; hub: { label: string; href: string }; alt: boolean }) {
  return (
    <section id={id} className={`scroll-mt-20 ${alt ? "bg-light" : "bg-white"}`}>
      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 md:py-20">
        <h2 className="text-3xl font-bold tracking-tight text-navy">{title}</h2>
        <p className="mt-2 text-gray-600">{lead}</p>
        <Link href={hub.href} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-green-dark hover:underline">
          Start with {hub.label}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <div className="mt-8 space-y-6">
          {casesForAudience(id).map((u) => (
            <UseCaseCard key={u.id} u={u} />
          ))}
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section className="border-t border-gray-100 bg-light">
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 md:py-20">
        <h2 className="text-3xl font-bold tracking-tight text-navy">Common questions</h2>
        <div className="mt-8 space-y-3">
          {HOW_IT_WORKS_FAQ.map((f) => (
            <details key={f.q} className="group rounded-xl border border-gray-200 bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-medium text-navy">
                {f.q}
                <ArrowRight className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open:rotate-90" aria-hidden="true" />
              </summary>
              <p className="border-t border-gray-100 px-5 pb-5 pt-4 text-sm leading-relaxed text-gray-600">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function ClosingCta() {
  return (
    <section className="bg-navy" data-testid="how-it-works-closing">
      <div className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div>
          <h2 className="text-2xl font-bold text-white sm:text-3xl">Ready to start?</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-navy-100">
            {["Free to join", "No credit card", "One account for everything"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="h-4 w-4 text-green-primary" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap">
          <TrackedLink href="/signup" event="how_it_works_signup_click" className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy transition-colors hover:bg-green-hover">
            Create Your Free Account <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </TrackedLink>
          <div className="flex flex-col gap-2">
            <TrackedLink href={TEN_TEN_TEN.applyHref} event="how_it_works_sba_apply_click" aria-describedby="how-it-works-closing-subtitle how-it-works-closing-context" className="inline-flex items-center justify-center rounded-xl border border-white/30 px-6 py-3.5 text-center font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary">
              {TEN_TEN_TEN.applyLabel}
            </TrackedLink>
            <div className="max-w-xs self-center text-center text-white">
              <p id="how-it-works-closing-subtitle" className="text-sm font-semibold">{TEN_TEN_TEN.applySubtitle}</p>
              <p id="how-it-works-closing-context" className="text-xs">{TEN_TEN_TEN.applySubtitleContext}</p>
              <p className="mt-1 text-xs">{TEN_TEN_TEN.disclaimer}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function HowItWorksPage() {
  return (
    <>
      <Hero />
      <GettingStarted />
      {AUDIENCES.map((a, i) => (
        <AudienceSection key={a.id} id={a.id} title={a.title} lead={a.lead} hub={a.hub} alt={i % 2 === 1} />
      ))}
      <Faq />
      <ClosingCta />
    </>
  );
}

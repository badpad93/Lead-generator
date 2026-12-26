import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { SERVICES, serviceBySlug } from "@/lib/experience/services";
import { signupHref } from "@/lib/experience/returnPath";
import TrackedLink from "@/app/components/experience/TrackedLink";
import ServiceIcon from "@/app/components/experience/ServiceIcon";

/**
 * Focused service journey: what this is, what you can do with it, and one
 * clear next step. The signup link carries the intent so the visitor's
 * interest is preselected and they return here-ish once verified.
 */

export function generateStaticParams() {
  return SERVICES.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const s = serviceBySlug(slug);
  if (!s) return {};
  return { title: `${s.title} | Vending Connector`, description: s.summary, alternates: { canonical: `/services/${s.slug}` } };
}

export default async function ServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = serviceBySlug(slug);
  if (!s) notFound();
  const related = SERVICES.filter((o) => o.audience === s.audience && o.slug !== s.slug).slice(0, 3);
  return (
    <>
      <section className="bg-navy text-white">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 md:py-20">
          <Link href="/#explore" className="inline-flex items-center gap-1 text-sm text-navy-100 hover:text-white">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All services
          </Link>
          <div className="mt-6 flex items-center gap-3">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-green-primary text-navy">
              <ServiceIcon slug={s.slug} className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold uppercase tracking-wider text-green-primary">{s.title}</p>
          </div>
          <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight sm:text-5xl">{s.headline}</h1>
          <p className="mt-4 max-w-2xl text-lg text-navy-100">{s.summary}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <TrackedLink
              href={signupHref(s.slug)}
              event="service_signup_click"
              eventProps={{ service: s.slug }}
              data-testid="service-signup"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy transition-colors hover:bg-green-hover"
            >
              Create Your Free Account <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </TrackedLink>
            <Link
              href={`/login?redirect=${encodeURIComponent(s.next)}`}
              className="inline-flex items-center justify-center rounded-xl border border-white/30 px-6 py-3.5 font-semibold text-white hover:bg-white/10"
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>
      <section className="bg-white">
        <div className="mx-auto grid max-w-4xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2">
          <div>
            <h2 className="text-xl font-bold text-navy">With a free account you can</h2>
            <ul className="mt-4 space-y-3">
              {s.points.map((p) => (
                <li key={p} className="flex gap-3 text-gray-700">
                  <Check className="mt-0.5 h-5 w-5 shrink-0 text-green-dark" aria-hidden="true" />
                  {p}
                </li>
              ))}
            </ul>
            {s.explore && (
              <Link href={s.explore.href} className="mt-6 inline-flex items-center gap-1 font-semibold text-green-dark hover:underline">
                {s.explore.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
          {related.length > 0 && (
            <div>
              <h2 className="text-xl font-bold text-navy">Also on Vending Connector</h2>
              <ul className="mt-4 space-y-2">
                {related.map((o) => (
                  <li key={o.slug}>
                    <Link href={`/services/${o.slug}`} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-navy-50">
                      <ServiceIcon slug={o.slug} className="h-5 w-5 text-green-dark" />
                      <span className="font-medium text-navy">{o.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

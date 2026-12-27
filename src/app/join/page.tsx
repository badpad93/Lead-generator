import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import TrackedLink from "@/app/components/experience/TrackedLink";
import ServiceIcon from "@/app/components/experience/ServiceIcon";
import { joinContextFor, joinLoginHref, joinNext, joinSignupHref } from "@/lib/experience/joinContexts";

/**
 * Contextual registration (Sprint 3). Signed-out visitors who open a gated
 * marketplace page land here (the proxy sets ?next=) and see what an
 * account unlocks for what they were doing. Signup and sign-in both return
 * them to that page; ?rep= credit is passed on. Grants nothing by itself:
 * the destination page still applies its own access rules.
 */

export const metadata: Metadata = {
  title: "Create Your Free Account",
  description: "Create a free Vending Connector account to continue.",
  robots: { index: false, follow: false },
};

const ICONS: Record<string, string> = {
  locations: "location-marketplace",
  equipment: "equipment",
  routes: "routes",
  operators: "business-vending",
  business: "business-vending",
  coffee: "coffee",
  locator: "locators",
  website: "website",
};

function first(v: string | string[] | undefined): string | null {
  return (Array.isArray(v) ? v[0] : v) ?? null;
}

export default async function JoinPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = joinNext(first(params.next));
  const ctx = joinContextFor(next);
  const signup = joinSignupHref(ctx, next, first(params.rep));
  return (
    <section className="bg-light">
      <div className="mx-auto max-w-xl px-4 py-12 sm:py-20">
        <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm sm:p-10" data-testid="join-panel" data-context={ctx.id}>
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-green-50 text-green-dark">
            <ServiceIcon slug={ICONS[ctx.id] ?? "ai-vending"} className="h-6 w-6" />
          </span>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-navy">{ctx.headline}</h1>
          <p className="mt-2 text-gray-600">{ctx.lead}</p>
          <ul className="mt-6 space-y-3" data-testid="join-benefits">
            {ctx.benefits.map((b) => (
              <li key={b} className="flex gap-3 text-navy">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-green-primary" aria-hidden="true" />
                {b}
              </li>
            ))}
          </ul>
          <TrackedLink
            href={signup}
            event="join_signup_click"
            eventProps={{ context: ctx.id }}
            data-testid="join-signup"
            className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-4 text-lg font-bold text-navy transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary"
          >
            Create Your Free Account
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </TrackedLink>
          <p className="mt-3 text-center text-sm text-gray-500">Free. Takes about a minute.</p>
          <p className="mt-6 border-t border-gray-100 pt-6 text-center text-gray-700">
            Already a member?{" "}
            <Link href={joinLoginHref(next)} className="font-semibold text-green-dark hover:underline" data-testid="join-signin">
              Sign In
            </Link>
          </p>
        </div>
        {ctx.useCase && (
          <p className="mt-6 text-center text-sm text-gray-600">
            <Link href={`/how-it-works#${ctx.useCase}`} className="font-medium text-navy hover:underline">
              See how it works
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}

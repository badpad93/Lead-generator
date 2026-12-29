"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Phone } from "lucide-react";
import { fetchGoalState } from "@/app/components/journeys/journeyClient";
import { SUPPORT_PHONE_HREF } from "@/lib/capabilities/navigation";
import type { RelatedItem } from "@/lib/journeys/related";

/**
 * S4-01D shared confirmation for customer submissions: it says the
 * submission succeeded, what was sent, what happens next, where to follow
 * it and how to get help. Copy comes from each caller and only repeats
 * commitments the business already makes (no approval, timing or outcome
 * promises). It is rendered only after the server confirmed the save, and
 * reloading the page never re-submits: the form posts with fetch.
 */

export interface ConfirmationProps {
  title: string;
  lead: string;
  /** Non-sensitive recap of what was submitted. */
  summary?: Array<{ label: string; value: string }>;
  next: string[];
  primary: { label: string; href: string };
  secondary?: { label: string; href: string };
  related?: RelatedItem[];
  testId?: string;
}

/** Hides financing suggestions from customers who told us they don't need it. */
function useRelated(items: RelatedItem[]): RelatedItem[] {
  const [noFinancing, setNoFinancing] = useState(false);
  useEffect(() => {
    if (!items.some((i) => i.id === "financing")) return;
    fetchGoalState()
      .then((s) => setNoFinancing(!!s.experience?.financing_not_needed))
      .catch(() => undefined);
  }, [items]);
  return noFinancing ? items.filter((i) => i.id !== "financing") : items;
}

function Related({ items }: { items: RelatedItem[] }) {
  const shown = useRelated(items);
  if (shown.length === 0) return null;
  return (
    <section className="mt-8 border-t border-gray-100 pt-6 text-left" aria-labelledby="related-title" data-testid="confirmation-related">
      <h2 id="related-title" className="text-sm font-semibold text-navy">You might also need</h2>
      <ul className="mt-3 space-y-2">
        {shown.map((r) => (
          <li key={r.id}>
            <Link href={r.href} className="group flex items-start justify-between gap-3 rounded-xl border border-gray-200 px-4 py-3 hover:border-navy-100 hover:bg-navy-50" data-related={r.id}>
              <span>
                <span className="block text-sm font-semibold text-navy">{r.title}</span>
                <span className="mt-0.5 block text-xs text-gray-600">{r.reason}</span>
              </span>
              <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-gray-400 group-hover:text-navy" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Summary({ rows }: { rows: NonNullable<ConfirmationProps["summary"]> }) {
  if (rows.length === 0) return null;
  return (
    <section className="mt-6 rounded-xl bg-light px-4 py-3 text-left" aria-labelledby="summary-title">
      <h2 id="summary-title" className="text-sm font-semibold text-navy">What you submitted</h2>
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt className="text-gray-500">{r.label}</dt>
            <dd className="break-words font-medium text-navy">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function SubmissionConfirmation(p: ConfirmationProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="min-h-[calc(100vh-160px)] px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-xl rounded-2xl border border-gray-100 bg-white p-6 text-center shadow-sm sm:p-10" data-testid={p.testId ?? "submission-confirmation"}>
        <CheckCircle2 className="mx-auto h-12 w-12 text-green-primary" aria-hidden="true" />
        <h1 ref={heading} tabIndex={-1} className="mt-4 text-2xl font-bold text-navy outline-none sm:text-3xl">
          {p.title}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-gray-700">{p.lead}</p>
        <Summary rows={p.summary ?? []} />
        <section className="mt-6 text-left" aria-labelledby="next-title">
          <h2 id="next-title" className="text-sm font-semibold text-navy">What happens next</h2>
          <ol className="mt-2 space-y-2" data-testid="confirmation-next">
            {p.next.map((line, i) => (
              <li key={line} className="flex gap-3 text-sm text-gray-700">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy-50 text-xs font-bold text-navy" aria-hidden="true">{i + 1}</span>
                <span className="pt-0.5">{line}</span>
              </li>
            ))}
          </ol>
        </section>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href={p.primary.href} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3 text-sm font-semibold text-navy hover:bg-green-hover">
            {p.primary.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          {p.secondary && (
            <Link href={p.secondary.href} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-gray-200 px-6 py-3 text-sm font-semibold text-navy hover:bg-gray-50">
              {p.secondary.label}
            </Link>
          )}
        </div>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-sm text-gray-600">
          <Phone className="h-4 w-4" aria-hidden="true" /> Questions?{" "}
          <a href={SUPPORT_PHONE_HREF} className="font-semibold text-green-dark hover:underline">
            Call (888) 851-1462
          </a>
        </p>
        {p.related && <Related items={p.related} />}
      </div>
    </div>
  );
}

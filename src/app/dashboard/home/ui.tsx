import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, AlertCircle, Lightbulb } from "lucide-react";
import { formatMoney, statusLabel, type LaunchStep, type Recommendation, type RecentItem } from "@/lib/experience/home";

/** Shared, quiet building blocks for every personalized home. */

export function Section({ title, action, children }: { title: string; action?: { label: string; href: string }; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-navy">{title}</h2>
        {action && (
          <Link href={action.href} className="inline-flex items-center gap-1 text-sm font-semibold text-green-dark hover:underline">
            {action.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export interface Stat {
  label: string;
  value: string | number;
  href: string;
  /** Visible call to action inside the card's link, naming where it goes. */
  action?: string;
}

export function Stats({ stats }: { stats: Stat[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="home-stats">
      {stats.map((s) => (
        <Link key={s.label} href={s.href} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition-colors hover:border-navy-100">
          <p className="text-2xl font-bold text-navy">{s.value}</p>
          <p className="mt-1 text-sm text-gray-600">{s.label}</p>
          {s.action && (
            <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-green-dark">
              {s.action} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}

export function Empty({ text, cta }: { text: string; cta?: { label: string; href: string } }) {
  return (
    <div className="rounded-xl bg-light px-4 py-6 text-center">
      <p className="text-sm text-gray-600">{text}</p>
      {cta && (
        <Link href={cta.href} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-green-dark hover:underline">
          {cta.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

function itemDate(d: string | null): string {
  if (!d) return "";
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? "" : t.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function Items({ items, empty }: { items: RecentItem[]; empty: React.ReactNode }) {
  if (items.length === 0) return <>{empty}</>;
  return (
    <ul className="divide-y divide-gray-100">
      {items.map((i) => (
        <li key={i.id}>
          <Link href={i.href} className="flex items-center justify-between gap-3 py-3 hover:text-green-dark">
            <span className="min-w-0">
              <span className="block truncate font-medium text-navy">{i.title}</span>
              <span className="block text-xs text-gray-500">{[statusLabel(i.status), itemDate(i.date)].filter(Boolean).join(" · ")}</span>
            </span>
            {i.amount != null && <span className="shrink-0 text-sm font-semibold text-navy">{formatMoney(i.amount)}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function NextSteps({ steps }: { steps: LaunchStep[] }) {
  const next = steps.find((s) => !s.done);
  const done = steps.filter((s) => s.done).length;
  return (
    <Section title="Your launch plan">
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} aria-label="Launch progress">
        <div className="h-full rounded-full bg-green-primary" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="space-y-2" data-testid="launch-steps">
        {steps.map((s) => (
          <li key={s.key}>
            <Link href={s.href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${s === next ? "bg-green-50 ring-1 ring-green-200" : "hover:bg-navy-50"}`}>
              {s.done ? <CheckCircle2 className="h-5 w-5 text-green-dark" aria-label="Done" /> : <Circle className="h-5 w-5 text-gray-300" aria-label="Not done" />}
              <span className={`flex-1 text-sm ${s.done ? "text-gray-500 line-through" : "font-semibold text-navy"}`}>{s.label}</span>
              {s === next && <span className="text-xs font-semibold text-green-dark">Next step</span>}
            </Link>
          </li>
        ))}
      </ol>
    </Section>
  );
}

export function Attention({ items }: { items: RecentItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5" data-testid="home-attention">
      <p className="flex items-center gap-2 font-semibold text-amber-900">
        <AlertCircle className="h-5 w-5" aria-hidden="true" /> Needs your attention
      </p>
      <ul className="mt-2 space-y-1">
        {items.map((i) => (
          <li key={i.id}>
            <Link href={i.href} className="text-sm text-amber-900 underline-offset-2 hover:underline">
              {i.title}: {statusLabel(i.status)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Recommendations({ recs }: { recs: Recommendation[] }) {
  if (recs.length === 0) return null;
  return (
    <div className="grid gap-3 md:grid-cols-2" data-testid="home-recommendations">
      {recs.map((r) => (
        <div key={r.key} className="flex gap-3 rounded-2xl border border-navy-100 bg-navy-50 p-5">
          <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />
          <div>
            <p className="font-semibold text-navy">{r.title}</p>
            <p className="mt-1 text-sm text-gray-700">{r.body}</p>
            <Link href={r.href} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-green-dark hover:underline">
              {r.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}

export function QuickLinks({ links }: { links: Array<{ label: string; href: string }> }) {
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className="rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-navy-100 hover:bg-navy-50">
          {l.label}
        </Link>
      ))}
    </div>
  );
}

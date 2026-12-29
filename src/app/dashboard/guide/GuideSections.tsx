import Link from "next/link";
import { AlertCircle, ArrowRight, Compass, History, Lightbulb } from "lucide-react";
import { GOALS } from "@/lib/journeys/goals";
import type { CustomerGuide } from "@/lib/journeys/guide";
import type { NextAction, ResumeItem } from "@/lib/journeys/recommend";

/** B, D and G of the guided home. Everything shown comes from the guide. */

/** A. One sentence under "Welcome back", from the customer's own progress. */
export function welcomeLine(guide: CustomerGuide): string {
  const [primary] = guide.journeys;
  if (!primary) return "Let's set up your account around what you want to do.";
  if (guide.next.kind === "action_required") return "One thing needs your attention before it can move forward.";
  if (primary.status === "completed") return `You're all caught up on ${primary.name}.`;
  return `You've completed ${primary.completed} of ${primary.applicable} steps toward ${primary.name}.`;
}

const NEXT_STYLE: Record<NextAction["kind"], { label: string; tone: string }> = {
  action_required: { label: "Needs your attention", tone: "border-amber-200 bg-amber-50" },
  resume: { label: "Continue where you left off", tone: "border-navy-100 bg-white" },
  journey: { label: "Your next step", tone: "border-green-200 bg-white" },
  pending: { label: "In review", tone: "border-navy-100 bg-white" },
  opportunity: { label: "Worth a look", tone: "border-navy-100 bg-white" },
  discover: { label: "Get started", tone: "border-green-200 bg-white" },
  complete: { label: "You're up to date", tone: "border-green-200 bg-white" },
};

/** B. The single recommended next action, with the reason it was chosen. */
export function NextStepCard({ next }: { next: NextAction }) {
  const style = NEXT_STYLE[next.kind];
  return (
    <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${style.tone}`} aria-labelledby="next-step-title" data-testid="next-step" data-kind={next.kind}>
      <p className="text-xs font-semibold uppercase tracking-wider text-green-dark">Your Next Step</p>
      <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="next-step-title" className="text-xl font-bold text-navy">
            {next.title}
          </h2>
          <p className="mt-1 text-sm text-gray-700">{next.description}</p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500" data-testid="next-step-reason">
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              <span className="sr-only">{style.label}: </span>
              {next.reason}
            </span>
          </p>
        </div>
        <Link href={next.href} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-green-primary px-5 py-3 text-sm font-semibold text-navy hover:bg-green-hover">
          {next.cta} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

function ResumeRow({ item }: { item: ResumeItem }) {
  return (
    <li>
      <Link href={item.href} className="flex items-center justify-between gap-3 rounded-xl px-3 py-3 hover:bg-navy-50">
        <span className="flex min-w-0 items-start gap-3">
          {item.urgent ? <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-label="Needs your attention" /> : <History className="mt-0.5 h-5 w-5 shrink-0 text-navy" aria-hidden="true" />}
          <span className="min-w-0">
            <span className="block truncate font-semibold text-navy">{item.title}</span>
            <span className="block text-sm text-gray-600">{item.description}</span>
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-green-dark">{item.cta}</span>
      </Link>
    </li>
  );
}

/** D. Real saved work only; hidden when there is none. */
export function ContinueSection({ items }: { items: ResumeItem[] }) {
  if (items.length === 0) return null;
  return (
    <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="continue-title" data-testid="continue">
      <h2 id="continue-title" className="mb-2 text-lg font-bold text-navy">
        Continue where you left off
      </h2>
      <ul className="divide-y divide-gray-100">
        {items.map((i) => (
          <ResumeRow key={i.key} item={i} />
        ))}
      </ul>
    </section>
  );
}

function RelatedServices({ items }: { items: CustomerGuide["related"] }) {
  if (items.length === 0) return null;
  return (
    <div data-testid="related-services">
      <h3 className="text-sm font-semibold text-navy">Pairs well with your goals</h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((r) => (
          <li key={r.id}>
            <Link href={r.href} className="group flex h-full items-start justify-between gap-3 rounded-xl border border-gray-200 px-4 py-3 hover:border-navy-100 hover:bg-navy-50" data-related={r.id}>
              <span>
                <span className="block text-sm font-semibold text-navy">{r.title}</span>
                <span className="mt-0.5 block text-xs text-gray-600">{r.reason}</span>
              </span>
              <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-gray-400 group-hover:text-navy" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OtherGoals({ guide }: { guide: CustomerGuide }) {
  if (guide.explore.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold text-navy">Add another goal</h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {guide.explore.map((g) => (
          <li key={g}>
            <Link href={`/dashboard/goals?add=${g}`} className="block h-full rounded-xl border border-gray-200 px-4 py-3 hover:border-navy-100 hover:bg-navy-50" data-goal={g}>
              <span className="block text-sm font-semibold text-navy">{GOALS[g].name}</span>
              <span className="mt-0.5 block text-xs text-gray-600">{guide.goals.suggestions.includes(g) ? "Suggested from your activity" : GOALS[g].statement}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * G. Explore more (S4-01D): a few services that pair with the customer's
 * goals, then other goals. Nothing already done, removed or declined.
 */
export function ExploreMore({ guide }: { guide: CustomerGuide }) {
  if (guide.related.length === 0 && guide.explore.length === 0) return null;
  return (
    <section className="space-y-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="explore-title" data-testid="explore-more">
      <div>
        <h2 id="explore-title" className="flex items-center gap-2 text-lg font-bold text-navy">
          <Compass className="h-5 w-5" aria-hidden="true" /> Explore more
        </h2>
        <p className="mt-1 text-sm text-gray-600">Other things you can do on Vending Connector.</p>
      </div>
      <RelatedServices items={guide.related} />
      <OtherGoals guide={guide} />
    </section>
  );
}

import Link from "next/link";
import { Clock } from "lucide-react";
import type { LocatorNotice } from "@/lib/locatorApproval";
import { formatMoney, type HomeSummary } from "@/lib/experience/home";
import { Empty, Items, Section, Stats } from "./ui";

const TONE: Record<LocatorNotice["kind"], string> = {
  incomplete: "border-amber-200 bg-amber-50",
  pending: "border-navy-100 bg-navy-50",
  changes_requested: "border-amber-200 bg-amber-50",
  approved: "border-green-200 bg-green-50",
  rejected: "border-red-200 bg-red-50",
};

/** ONB-01 locator status (same wording and test hooks as before). */
export function LocatorStatus({ notice }: { notice: LocatorNotice | null }) {
  if (!notice) return null;
  return (
    <div className={`rounded-2xl border p-5 ${TONE[notice.kind]}`} data-testid="locator-status" data-state={notice.kind}>
      <div className="mb-2 flex items-center gap-2">
        <Clock className="h-5 w-5 text-navy" aria-hidden="true" />
        <h2 className="font-bold text-navy">{notice.title}</h2>
        <span className="ml-auto rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-navy ring-1 ring-black/5">{notice.label}</span>
      </div>
      <p className="text-sm text-gray-700">{notice.body}</p>
      {notice.actions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {notice.actions.map((a) => (
            <Link key={a.href} href={a.href} className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-green-dark ring-1 ring-green-200 hover:bg-green-100">
              {a.label} →
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function LocatorHomeView({ h }: { h: HomeSummary }) {
  const l = h.locator;
  return (
    <div className="space-y-4" data-testid="home-locator">
      <LocatorStatus notice={h.locatorNotice} />
      {l && (
        <>
          <Stats
            stats={[
              { label: "Open operator requests", value: l.openContracts, href: "/placement/contracts" },
              { label: "Submissions pending", value: l.submissions.pending, href: "/placement/submissions" },
              { label: "Accepted by operators", value: l.submissions.accepted, href: "/placement/submissions" },
              { label: "Paid out", value: formatMoney(l.earnings.paid), href: "/placement/earnings" },
            ]}
          />
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Section title="Your recent submissions" action={{ label: "All submissions", href: "/placement/submissions" }}>
                <Items items={l.recentSubmissions} empty={<Empty text="No submissions yet. Pick an operator request to work on." cta={{ label: "See operator requests", href: "/placement/contracts" }} />} />
              </Section>
            </div>
            <Section title="Earnings" action={{ label: "Payouts", href: "/placement/payouts" }}>
              <p className="text-sm text-gray-600">Pending</p>
              <p className="text-2xl font-bold text-navy">{formatMoney(l.earnings.pending)}</p>
              <p className="mt-3 text-sm text-gray-600">Paid</p>
              <p className="text-2xl font-bold text-navy">{formatMoney(l.earnings.paid)}</p>
            </Section>
          </div>
        </>
      )}
    </div>
  );
}

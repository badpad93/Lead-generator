"use client";

import Link from "next/link";
import { BellRing } from "lucide-react";
import { useFollowUps } from "./leads/useFollowUps";

const TILES = [
  { key: "overdue", label: "Overdue", tone: "text-red-600" },
  { key: "dueToday", label: "Due today", tone: "text-amber-700" },
  { key: "notContacted", label: "Not yet contacted", tone: "text-gray-900" },
] as const;

/** S4-01: follow-up counts on the sales dashboard, linking to the queue. */
export default function FollowUpSummary({ token }: { token: string }) {
  const { data, error } = useFollowUps(token);
  if (error) return null;
  return (
    <section aria-labelledby="follow-up-summary-title" className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="follow-up-summary-title" className="flex items-center gap-2 text-base font-semibold text-gray-900">
          <BellRing className="h-5 w-5 text-green-600" /> Lead follow-ups
        </h2>
        <Link href="/sales/leads#follow-ups" className="text-sm font-medium text-green-700 hover:underline">
          Open follow-ups
        </Link>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        {TILES.map((t) => (
          <div key={t.key}>
            <dt className="text-xs text-gray-500">{t.label}</dt>
            <dd className={`text-2xl font-bold ${t.tone}`}>{data ? data.counts[t.key] : "–"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

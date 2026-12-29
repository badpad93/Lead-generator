"use client";

import { useEffect, useState } from "react";
import { Loader2, Target } from "lucide-react";
import type { CrmGoalSummary, CrmJourneySummary } from "@/lib/journeys/guide";

/**
 * S4-01C "Customer Goals" in the Edit Lead modal: what the customer wants
 * to accomplish and how far along they are, from the same calculation as
 * their dashboard. Read-only context for relevant follow-up. Scoped on the
 * server like the activity panel; shows no application answers.
 */

type Payload = { account: false } | ({ account: true } & CrmGoalSummary);

function useCustomerGoals(leadId: string, token: string) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sales/leads/${leadId}/customer-goals`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok) setData(body as Payload);
        else setError(body.error || "Failed to load customer goals");
      })
      .catch(() => !cancelled && setError("Failed to load customer goals"));
    return () => {
      cancelled = true;
    };
  }, [leadId, token]);
  return { data, error };
}

const STATUS: Record<CrmJourneySummary["status"], string> = {
  not_started: "Not started",
  in_progress: "In progress",
  awaiting_review: "Waiting on a review",
  action_required: "Customer action needed",
  completed: "Completed",
  no_steps: "No steps",
};

function when(iso: string | null): string {
  if (!iso) return "No activity yet";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "Unknown" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function Journey({ j }: { j: CrmJourneySummary }) {
  return (
    <li className="rounded-lg border border-gray-100 p-3" data-testid="crm-journey" data-goal={j.goal}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-navy">
          {j.name}
          {j.primary && <span className="ml-2 rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-dark">Primary</span>}
        </p>
        <p className="text-xs text-gray-600" data-testid="crm-journey-count">
          {j.completed} of {j.applicable} applicable steps · {j.percent}% · {STATUS[j.status]}
        </p>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={j.percent} aria-label={`${j.name} progress`}>
        <div className="h-full rounded-full bg-green-primary" style={{ width: `${j.percent}%` }} />
      </div>
      {j.nextStep && <p className="mt-2 text-xs text-gray-700">Next step: {j.nextStep}</p>}
      {j.milestones.length > 0 && <p className="mt-1 text-xs text-gray-500">Done: {j.milestones.join(" · ")}</p>}
    </li>
  );
}

function Body({ data }: { data: Payload }) {
  if (!data.account) return <p className="text-sm text-gray-500">No Vending Connector account uses this lead&apos;s email yet.</p>;
  if (data.journeys.length === 0) return <p className="text-sm text-gray-500">The customer hasn&apos;t chosen any goals yet.</p>;
  return (
    <div className="space-y-3">
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-gray-500">Primary goal</dt>
          <dd className="font-medium text-navy">{data.primary ?? "None chosen"}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Other interests</dt>
          <dd className="font-medium text-navy">{data.interests.length ? data.interests.join(", ") : "None"}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Last activity</dt>
          <dd className="font-medium text-navy">{when(data.lastActivityAt)}</dd>
        </div>
      </dl>
      {data.source === "suggested" && <p className="text-xs text-amber-700">Suggested from how they joined and their activity; the customer hasn&apos;t confirmed these goals.</p>}
      <ul className="space-y-2">
        {data.journeys.map((j) => (
          <Journey key={j.goal} j={j} />
        ))}
      </ul>
      {data.partial && <p className="text-xs text-gray-500">Some statuses couldn&apos;t be loaded; progress may be understated.</p>}
    </div>
  );
}

export default function LeadGoalsSection({ leadId, token }: { leadId: string; token: string }) {
  const { data, error } = useCustomerGoals(leadId, token);
  return (
    <section className="mt-6 border-t border-gray-100 pt-5" data-testid="lead-customer-goals" aria-labelledby="lead-goals-title">
      <h3 id="lead-goals-title" className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
        <Target className="h-4 w-4" aria-hidden="true" /> Customer Goals
      </h3>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!error && !data && <Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-label="Loading customer goals" />}
      {data && <Body data={data} />}
    </section>
  );
}

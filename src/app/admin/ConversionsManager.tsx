"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import type { ConversionReport } from "@/lib/conversionMetrics";
import { LOCATOR_STATE_LABELS } from "@/lib/locatorApproval";
import LeadGeneratorUsage from "./LeadGeneratorUsage";

/* ANA-01: where registrations and leads come from, and how far they get. */

const PERIODS = [7, 30, 90] as const;
const LOCATOR_LABEL: Record<string, string> = {
  pending_approval: LOCATOR_STATE_LABELS.pending,
  changes_requested: LOCATOR_STATE_LABELS.changes_requested,
  approved: LOCATOR_STATE_LABELS.approved,
  rejected: LOCATOR_STATE_LABELS.rejected,
};

function Breakdown({ title, data, label }: { title: string; data: Record<string, number>; label?: (k: string) => string }) {
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <h3 className="mb-2 text-sm font-semibold text-gray-900">{title}</h3>
      {rows.length === 0 ? <p className="text-sm text-gray-400">None in this period.</p> : (
        <table className="w-full text-sm">
          <tbody>
            {rows.map(([k, n]) => (
              <tr key={k} className="border-t border-gray-100 first:border-0">
                <td className="py-1 text-gray-600">{label ? label(k) : k}</td>
                <td className="py-1 text-right font-semibold tabular-nums text-gray-900">{n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{value}</p>
    </div>
  );
}

export default function ConversionsManager({ token }: { token: string }) {
  const [days, setDays] = useState<number>(30);
  const [report, setReport] = useState<ConversionReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (d: number) => {
    const res = await fetch(`/api/admin/analytics/conversions?days=${d}`, { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Failed to load");
    return data as ConversionReport;
  }, [token]);

  useEffect(() => {
    let live = true;
    load(days).then((r) => { if (live) setReport(r); }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [days, load]);

  const reg = report?.registrations;
  const verifiedPct = reg && reg.total ? `${Math.round((reg.verified / reg.total) * 100)}%` : "—";

  return (
    <div className="space-y-4" data-testid="conversions">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-gray-900">Conversions</h2>
          <p className="text-sm text-gray-500">Registrations and leads by source, from first visit to approval.</p>
        </div>
        <div className="flex gap-1">
          {PERIODS.map((p) => (
            <button key={p} type="button" onClick={() => setDays(p)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${days === p ? "bg-green-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>
              {p} days
            </button>
          ))}
        </div>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {!report ? (
        <div className="flex items-center gap-2 p-6 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Registrations" value={report.registrations.total} />
            <Stat label="Verified email" value={verifiedPct} />
            <Stat label="CRM leads" value={report.leads.total} />
            <Stat label="Locators approved" value={report.locators.approved ?? 0} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Breakdown title="Leads by first-touch channel" data={report.leads.byChannel} />
            <Breakdown title="Leads by source" data={report.leads.bySource} />
            <Breakdown title="Registrations by account type" data={report.registrations.byRole} />
            <Breakdown title="Locator applications" data={report.locators} label={(k) => LOCATOR_LABEL[k] ?? k} />
          </div>
          <LeadGeneratorUsage token={token} days={days} />
        </>
      )}
    </div>
  );
}

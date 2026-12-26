"use client";

import { useEffect, useState } from "react";
import type { LeadGeneratorUsage as Usage } from "@/lib/leadGeneratorUsage";

/* REV-01: who uses the Lead Generator and how much (measurement only). */
export default function LeadGeneratorUsage({ token, days }: { token: string; days: number }) {
  const [usage, setUsage] = useState<Usage | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/lead-generator/usage?days=${days}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => { if (live) setUsage(u); })
      .catch(() => {});
    return () => { live = false; };
  }, [token, days]);

  if (!usage) return null;
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4" data-testid="lead-generator-usage">
      <h3 className="mb-1 text-sm font-semibold text-gray-900">Lead Generator usage</h3>
      <p className="mb-3 text-sm text-gray-500">
        {usage.totals.runs} runs by {usage.totals.accounts} account{usage.totals.accounts === 1 ? "" : "s"}, {usage.totals.leads} leads found
        {usage.totals.failed > 0 ? `, ${usage.totals.failed} failed` : ""}.
      </p>
      {usage.expiredButActive > 0 && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {usage.expiredButActive} subscription{usage.expiredButActive === 1 ? " is" : "s are"} still marked active after the paid period ended. Access is unchanged; review renewals.
        </p>
      )}
      {usage.top.length > 0 && (
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-gray-500">
            <tr><th className="py-1">Account</th><th className="py-1 text-right">Runs</th><th className="py-1 text-right">Leads</th></tr>
          </thead>
          <tbody>
            {usage.top.map((u) => (
              <tr key={u.user_id} className="border-t border-gray-100">
                <td className="py-1 text-gray-700">{u.name}<span className="ml-1 text-xs text-gray-400">{u.role}</span></td>
                <td className="py-1 text-right tabular-nums">{u.runs}</td>
                <td className="py-1 text-right tabular-nums">{u.leads}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

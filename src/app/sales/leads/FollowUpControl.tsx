"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { dateInputToIso, isoToDateInput } from "@/lib/sales/followUps";

/**
 * S4-01: set, change or clear a lead's next follow-up date, or log that the
 * lead was contacted. Writes only last_contacted_at and next_followup_at
 * through the existing lead PATCH, which checks the caller may edit the lead.
 * Nothing is sent to the customer.
 */
export default function FollowUpControl({ leadId, token, followUpAt, onSaved }: {
  leadId: string;
  token: string;
  followUpAt: string | null | undefined;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(isoToDateInput(followUpAt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  async function save(contacted: boolean) {
    setBusy(true);
    setError(null);
    const patch: Record<string, string | null> = { next_followup_at: dateInputToIso(date) };
    if (contacted) patch.last_contacted_at = new Date().toISOString();
    const res = await fetch(`/api/sales/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(patch),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setError("Couldn't save the follow-up. Please try again.");
      return;
    }
    onSaved();
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label htmlFor={inputId} className="flex flex-col text-xs font-medium text-gray-600">
        Next follow-up
        <input
          id={inputId}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          disabled={busy}
          className="mt-1 rounded-lg border border-gray-200 px-2 py-1.5 text-sm text-gray-900 focus:border-green-500 focus:outline-none"
        />
      </label>
      <button
        type="button"
        onClick={() => save(true)}
        disabled={busy}
        className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50 cursor-pointer"
      >
        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
        Log contact
      </button>
      <button
        type="button"
        onClick={() => save(false)}
        disabled={busy}
        className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
      >
        {date ? "Save date" : "Clear follow-up"}
      </button>
      {error && <p className="w-full text-xs text-red-600">{error}</p>}
    </div>
  );
}

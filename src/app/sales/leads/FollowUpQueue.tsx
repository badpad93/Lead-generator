"use client";

import { useState } from "react";
import { BellRing, Loader2 } from "lucide-react";
import type { SalesLead } from "@/lib/salesTypes";
import { dueLabel, type FollowUpCounts } from "@/lib/sales/followUps";
import FollowUpControl from "./FollowUpControl";
import { useFollowUps, type FollowUpData } from "./useFollowUps";

type Tab = "due" | "new";

interface RowProps {
  lead: SalesLead;
  tab: Tab;
  dayStart: Date;
  token: string;
  onOpenLead: (lead: SalesLead) => void;
  onSaved: () => void;
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function When({ lead, tab, dayStart }: Pick<RowProps, "lead" | "tab" | "dayStart">) {
  if (tab === "new") return <span className="text-gray-600">New since {shortDate(lead.created_at)}</span>;
  if (!lead.next_followup_at) return null;
  const due = dueLabel(lead.next_followup_at, dayStart);
  return <span className={`font-semibold ${due.overdue ? "text-red-600" : "text-amber-700"}`}>{due.text}</span>;
}

function RowMeta({ lead, tab, dayStart }: Pick<RowProps, "lead" | "tab" | "dayStart">) {
  const rep = lead.assigned_profile?.full_name;
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      <When lead={lead} tab={tab} dayStart={dayStart} />
      <span className="text-gray-500">Status: {lead.status}</span>
      {rep && <span className="text-gray-500">Rep: {rep}</span>}
      {lead.do_not_call && <span className="font-semibold text-red-600">Do not call</span>}
    </p>
  );
}

function QueueRow({ lead, tab, dayStart, token, onOpenLead, onSaved }: RowProps) {
  const contact = [lead.contact_name, lead.phone].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-col gap-3 py-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <button type="button" onClick={() => onOpenLead(lead)} className="text-left text-sm font-semibold text-gray-900 hover:text-green-700 hover:underline cursor-pointer">
          {lead.business_name}
        </button>
        <p className="text-xs text-gray-500">{contact || "No contact details"}</p>
        <RowMeta lead={lead} tab={tab} dayStart={dayStart} />
      </div>
      <FollowUpControl leadId={lead.id} token={token} followUpAt={lead.next_followup_at} onSaved={onSaved} />
    </li>
  );
}

function Summary({ counts }: { counts: FollowUpCounts }) {
  return (
    <p className="text-sm text-gray-600">
      <span className="font-semibold text-red-600">{counts.overdue} overdue</span>
      {" · "}
      <span className="font-semibold text-amber-700">{counts.dueToday} due today</span>
      {" · "}
      <span className="font-semibold text-gray-900">{counts.notContacted} not yet contacted</span>
    </p>
  );
}

const TABS: Array<{ id: Tab; label: string; list: string; empty: string }> = [
  { id: "due", label: "Due", list: "Follow-ups due", empty: "Nothing due. Leads with a follow-up date on or before today appear here." },
  { id: "new", label: "Not yet contacted", list: "Leads not yet contacted", empty: "Every new lead has been contacted or scheduled." },
];

function listsOf(data: FollowUpData): Record<Tab, { rows: SalesLead[]; total: number }> {
  return {
    due: { rows: data.due, total: data.counts.overdue + data.counts.dueToday },
    new: { rows: data.notContacted, total: data.counts.notContacted },
  };
}

function TabButton({ tab, active, total, onSelect }: { tab: (typeof TABS)[number]; active: boolean; total: number; onSelect: (t: Tab) => void }) {
  const tone = active ? "bg-green-600 text-white" : "border border-gray-200 text-gray-700 hover:bg-gray-50";
  return (
    <button type="button" aria-pressed={active} onClick={() => onSelect(tab.id)} className={`rounded-lg px-3 py-1.5 text-sm font-medium cursor-pointer ${tone}`}>
      {tab.label} ({total})
    </button>
  );
}

function QueueList({ data, tab, ...rowProps }: { data: FollowUpData; tab: (typeof TABS)[number] } & Pick<RowProps, "token" | "onOpenLead" | "onSaved">) {
  const { rows, total } = listsOf(data)[tab.id];
  if (rows.length === 0) return <p className="mt-3 text-sm text-gray-500">{tab.empty}</p>;
  return (
    <>
      <ul className="mt-2 divide-y divide-gray-100" aria-label={tab.list}>
        {rows.map((lead) => (
          <QueueRow key={`${tab.id}-${lead.id}`} lead={lead} tab={tab.id} dayStart={data.dayStart} {...rowProps} />
        ))}
      </ul>
      {total > rows.length && <p className="mt-2 text-xs text-gray-500">Showing the first {rows.length} of {total}.</p>}
    </>
  );
}

function Loading() {
  return <p className="mt-3 flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading follow-ups…</p>;
}

/**
 * S4-01 follow-up queue on the leads page: follow-ups due by the end of today
 * and new leads nobody has contacted after one business day. Shows only the
 * leads the lead list already shows this user.
 */
export default function FollowUpQueue({ token, refreshKey, onOpenLead, onChanged }: {
  token: string;
  refreshKey: unknown;
  onOpenLead: (lead: SalesLead) => void;
  onChanged: () => void;
}) {
  const { data, error, reload } = useFollowUps(token, refreshKey);
  const [tabId, setTabId] = useState<Tab>("due");
  const tab = TABS.find((t) => t.id === tabId) ?? TABS[0];
  const onSaved = () => {
    reload();
    onChanged();
  };

  return (
    <section id="follow-ups" aria-labelledby="follow-ups-title" className="mb-6 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="follow-ups-title" className="flex items-center gap-2 text-lg font-semibold text-gray-900">
          <BellRing className="h-5 w-5 text-green-600" /> Follow-ups
        </h2>
        {data && <Summary counts={data.counts} />}
      </div>
      <div className="mt-3 flex gap-2" role="group" aria-label="Follow-up lists">
        {TABS.map((t) => (
          <TabButton key={t.id} tab={t} active={t.id === tabId} total={data ? listsOf(data)[t.id].total : 0} onSelect={setTabId} />
        ))}
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {!data && !error && <Loading />}
      {data && <QueueList data={data} tab={tab} token={token} onOpenLead={onOpenLead} onSaved={onSaved} />}
    </section>
  );
}

"use client";

/**
 * Phase 0A (owner decision 1): authenticated payout workflow for
 * marketplace sales. The admin payout email links here instead of
 * carrying bank numbers. The list shows masked identifiers only; full
 * details are fetched for one payout at a time, admin-only, and every
 * reveal is recorded in audit_logs.
 */

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";

interface SalePayout {
  id: string;
  amount: number | null;
  payout_status: string | null;
  payout_reference: string | null;
  created_at: string;
  user_listings: { title: string | null } | null;
  seller: {
    full_name: string | null;
    email: string | null;
    payout_method: string | null;
    payout_bank_name: string | null;
    payout_masked: string | null;
    has_payout_details: boolean;
  } | null;
}

interface PayoutDetails {
  full_name: string | null;
  company_name: string | null;
  payout_method: string | null;
  payout_email: string | null;
  payout_bank_name: string | null;
  payout_routing_number: string | null;
  payout_account_number: string | null;
  payout_notes: string | null;
}

const FILTERS = ["pending", "completed", "all"] as const;

function money(n: number | null): string {
  return n == null ? "—" : `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
}

function DetailsPanel({ d }: { d: PayoutDetails | null }) {
  if (!d) return <p className="text-sm text-amber-700">No payout details on file for this seller.</p>;
  const rows: [string, string | null][] = [
    ["Business", d.company_name || d.full_name],
    ["Method", d.payout_method],
    ["Email / Zelle", d.payout_email],
    ["Bank", d.payout_bank_name],
    ["Routing #", d.payout_routing_number],
    ["Account #", d.payout_account_number],
    ["Notes", d.payout_notes],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-gray-500">{label}</dt>
          <dd className="font-mono select-all">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

function RowActions(props: { revealed: boolean; pending: boolean; busy: boolean; onReveal: () => void; onMarkPaid: () => void }) {
  const { revealed, pending, busy, onReveal, onMarkPaid } = props;
  return (
    <div className="flex gap-2">
      <button type="button" onClick={onReveal} disabled={busy} className="inline-flex items-center gap-1 rounded border px-3 py-1.5 text-sm">
        {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        {revealed ? "Hide" : "Show bank details"}
      </button>
      {pending && (
        <button type="button" onClick={onMarkPaid} disabled={busy} className="rounded bg-green-600 px-3 py-1.5 text-sm font-semibold text-white">
          Mark paid
        </button>
      )}
    </div>
  );
}

function rowSummary(p: SalePayout): string {
  const seller = p.seller?.full_name || "Seller";
  const destination = p.seller?.payout_masked || "no payout details";
  return `${seller} · ${destination} · status: ${p.payout_status || "pending"}`;
}

function PayoutRow(props: {
  p: SalePayout;
  highlighted: boolean;
  revealed: PayoutDetails | null | undefined;
  busy: boolean;
  onReveal: () => void;
  onMarkPaid: () => void;
}) {
  const { p, highlighted, revealed, busy, onReveal, onMarkPaid } = props;
  const isRevealed = revealed !== undefined;
  const frame = highlighted ? "border-green-500 bg-green-50" : "border-gray-200 bg-white";
  return (
    <li className={`rounded-lg border p-4 ${frame}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{p.user_listings?.title || "Listing"}</p>
          <p className="text-sm text-gray-600">{rowSummary(p)}</p>
          <p className="text-xs text-gray-400">Sale {money(p.amount)} · {new Date(p.created_at).toLocaleDateString()}</p>
        </div>
        <RowActions revealed={isRevealed} pending={p.payout_status !== "completed"} busy={busy} onReveal={onReveal} onMarkPaid={onMarkPaid} />
      </div>
      {isRevealed && (
        <div className="mt-3 rounded border border-gray-200 bg-gray-50 p-3">
          <DetailsPanel d={revealed ?? null} />
          <p className="mt-2 text-xs text-gray-500">This view was recorded in the audit log.</p>
        </div>
      )}
    </li>
  );
}

function SalePayoutsInner() {
  const router = useRouter();
  const highlight = useSearchParams().get("purchase");
  const [token, setToken] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");
  const [rows, setRows] = useState<SalePayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, PayoutDetails | null>>({});

  useEffect(() => {
    createBrowserClient().auth.getSession().then(({ data: { session } }) => {
      if (!session?.access_token) {
        router.push("/login?redirect=/admin/marketplace/sale-payouts");
        return;
      }
      setToken(session.access_token);
    });
  }, [router]);

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`/api/admin/payouts?status=${filter}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok) setRows(body.payouts || []);
        else setError(body.error || "Could not load payouts");
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) { setError("Could not load payouts"); setLoading(false); }
      });
    return () => { cancelled = true; };
  }, [token, filter, reloadKey]);

  async function toggleReveal(id: string) {
    if (id in revealed) {
      setRevealed((r) => { const c = { ...r }; delete c[id]; return c; });
      return;
    }
    setBusy(id);
    const res = await fetch(`/api/admin/payouts/${id}/bank-info`, { headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json().catch(() => ({}));
    if (res.ok) setRevealed((r) => ({ ...r, [id]: body.payout_details ?? null }));
    else setError(body.error || "Could not load bank details");
    setBusy(null);
  }

  async function markPaid(id: string) {
    const method = prompt("Payment method used (ACH, Zelle, Check, etc.)?", "ACH");
    if (method === null) return;
    const reference = prompt("Reference / confirmation # (optional)?", "") || undefined;
    setBusy(id);
    const res = await fetch("/api/admin/payouts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ purchase_id: id, payout_status: "completed", payout_method: method, payout_reference: reference }),
    });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error || "Could not mark paid");
    setBusy(null);
    load();
  }

  return (
    <div className="mx-auto max-w-5xl p-6">
      <Link href="/admin/marketplace/payouts" className="mb-4 inline-flex items-center gap-1 text-sm text-gray-500">
        <ArrowLeft className="h-4 w-4" /> Partner payouts
      </Link>
      <h1 className="mb-1 text-2xl font-bold">Marketplace sale payouts</h1>
      <p className="mb-4 text-sm text-gray-600">Seller payouts for completed marketplace listing sales. Bank details are shown on request and every view is logged.</p>
      <div className="mb-4 flex gap-2">
        {FILTERS.map((f) => (
          <button key={f} type="button" onClick={() => { setLoading(true); setFilter(f); }} className={`rounded-full px-3 py-1 text-sm ${filter === f ? "bg-gray-900 text-white" : "bg-gray-100"}`}>
            {f}
          </button>
        ))}
      </div>
      {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin" />
      ) : (
        <ul className="space-y-3">
          {rows.length === 0 && <li className="text-sm text-gray-500">No payouts.</li>}
          {rows.map((p) => (
            <PayoutRow
              key={p.id}
              p={p}
              highlighted={p.id === highlight}
              revealed={revealed[p.id]}
              busy={busy === p.id}
              onReveal={() => toggleReveal(p.id)}
              onMarkPaid={() => markPaid(p.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SalePayoutsPage() {
  return (
    <Suspense fallback={<Loader2 className="m-6 h-5 w-5 animate-spin" />}>
      <SalePayoutsInner />
    </Suspense>
  );
}

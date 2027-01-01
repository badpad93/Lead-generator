"use client";

import { useEffect, useState } from "react";
import { PRE_OWNED_CONDITIONS, EQUIPMENT_CLASS_LABELS, classifyEquipment, type EquipmentClass } from "@/lib/vendingTrader/classification";
import { CONDITION_COPY } from "@/lib/vendingTrader/conditions";
import type { AdminInquiry } from "@/lib/vendingTrader/server/inquiries";

/**
 * S4-02A additions to the machine listings screen: which marketplace each
 * listing belongs to, a filter for it, the condition that decides it and
 * the buyer inquiries. Approval and permissions are the existing ones.
 */
export type ClassFilter = EquipmentClass | "all";
type Row = Parameters<typeof classifyEquipment>[0];

const TONES: Record<EquipmentClass, string> = {
  resale: "bg-green-50 text-green-700 ring-green-200",
  new: "bg-blue-50 text-blue-700 ring-blue-200",
  manufacturer: "bg-gray-100 text-gray-700 ring-gray-200",
  unclassified: "bg-amber-50 text-amber-800 ring-amber-200",
};

export function EquipmentClassBadge({ row }: { row: Row }) {
  const c = classifyEquipment(row);
  return (
    <span className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TONES[c]}`} data-testid="equipment-class" data-class={c}>
      {EQUIPMENT_CLASS_LABELS[c]}
    </span>
  );
}

export function filterByClass<T extends Row>(rows: T[], filter: ClassFilter): T[] {
  return filter === "all" ? rows : rows.filter((r) => classifyEquipment(r) === filter);
}

const FILTERS: readonly ClassFilter[] = ["all", "resale", "new", "manufacturer", "unclassified"];

export function ClassFilterBar({ rows, value, onChange }: { rows: Row[]; value: ClassFilter; onChange: (f: ClassFilter) => void }) {
  return (
    <div role="group" aria-label="Filter by equipment type" className="flex flex-wrap gap-2" data-testid="class-filter">
      {FILTERS.map((f) => (
        <button
          key={f}
          type="button"
          aria-pressed={value === f}
          onClick={() => onChange(f)}
          className={`min-h-9 rounded-full border px-3 text-xs font-medium ${value === f ? "border-navy bg-navy text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}
        >
          {f === "all" ? "All" : EQUIPMENT_CLASS_LABELS[f]} ({filterByClass(rows, f).length})
        </button>
      ))}
    </div>
  );
}

export function ConditionSelect({ value, onChange, className }: { value: string; onChange: (v: string) => void; className: string }) {
  return (
    <div>
      <label htmlFor="admin-machine-condition" className="mb-1 block text-sm font-medium text-black-primary">Condition</label>
      <select id="admin-machine-condition" value={value} onChange={(e) => onChange(e.target.value)} className={className}>
        <option value="">Not stated</option>
        <option value="new">New</option>
        {PRE_OWNED_CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_COPY[c].label}</option>)}
      </select>
      <p className="mt-1 text-xs text-gray-500">A pre-owned condition lists the machine on Vending Trader once it&apos;s active, unless it belongs to a manufacturer. Vending Trader takes inquiries only, so Buy Now isn&apos;t shown there.</p>
    </div>
  );
}

function when(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function Inquiry({ i }: { i: AdminInquiry }) {
  const buyer = [i.buyer?.name, i.buyer?.email, i.buyer?.phone].filter(Boolean).join(" · ");
  return (
    <li className="py-3 text-sm" data-testid="admin-inquiry">
      <p className="font-medium text-black-primary">{i.listing?.title ?? "Listing removed"} <span className="font-normal text-black-primary/50">{when(i.createdAt)}</span></p>
      <p className="mt-0.5 break-words text-black-primary/70">{i.message || "No message."}</p>
      <p className="mt-0.5 break-words text-xs text-black-primary/60">{buyer || "Buyer account removed"}</p>
    </li>
  );
}

/** Buyer inquiries about machine listings, newest first. */
export function BuyerInquiries({ token }: { token: string }) {
  const [items, setItems] = useState<AdminInquiry[] | "loading" | "error">("loading");
  useEffect(() => {
    let live = true;
    fetch("/api/admin/machine-listings/inquiries", { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => (r.ok ? ((await r.json()) as { inquiries: AdminInquiry[] }).inquiries : "error" as const))
      .catch(() => "error" as const)
      .then((v) => live && setItems(v));
    return () => { live = false; };
  }, [token]);
  const notice = { loading: "Loading inquiries…", error: "Couldn't load inquiries." };
  return (
    <section className="rounded-xl border border-gray-100 p-4" aria-labelledby="inquiries-title" data-testid="buyer-inquiries">
      <h3 id="inquiries-title" className="text-base font-semibold text-black-primary">Buyer inquiries</h3>
      {typeof items === "string" && <p className="mt-2 text-sm text-black-primary/60">{notice[items]}</p>}
      {items.length === 0 && <p className="mt-2 text-sm text-black-primary/60">No inquiries yet.</p>}
      {typeof items !== "string" && <ul className="divide-y divide-gray-100">{items.map((i) => <Inquiry key={i.id} i={i} />)}</ul>}
    </section>
  );
}

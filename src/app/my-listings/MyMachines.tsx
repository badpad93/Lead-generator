"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getAccessToken } from "@/lib/auth";
import { formatPrice } from "@/lib/vendingTrader/listing";
import type { SellerListing } from "@/lib/vendingTrader/sellerStatus";

/** S4-02A: the seller's own machine listings and their review status (read-only). */
type State = SellerListing[] | "loading" | "error";

const TONES: Record<SellerListing["tone"], string> = {
  waiting: "bg-amber-50 text-amber-800",
  live: "bg-green-50 text-green-dark",
  closed: "bg-gray-100 text-gray-700",
};

async function load(): Promise<State> {
  try {
    const token = await getAccessToken();
    const res = await fetch("/api/machine-listings/mine", { headers: { Authorization: `Bearer ${token}` } });
    return res.ok ? ((await res.json()) as { listings: SellerListing[] }).listings : "error";
  } catch {
    return "error";
  }
}

function Row({ l }: { l: SellerListing }) {
  return (
    <li className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6" data-testid="my-machine">
      <div className="min-w-0">
        <p className="break-words font-semibold text-navy">{l.title}</p>
        <p className="text-sm text-gray-600">{[formatPrice(l.price), l.place].filter(Boolean).join(" · ")}</p>
        <p className="mt-1 text-sm text-gray-600">{l.note}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TONES[l.tone]}`}>{l.status}</span>
        {l.href && <Link href={l.href} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-green-dark hover:underline">View listing <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>}
      </div>
    </li>
  );
}

function Body({ state }: { state: State }) {
  if (state === "loading") return <p className="mt-3 text-sm text-gray-500">Loading your machines…</p>;
  if (state === "error") return <p role="alert" className="mt-3 text-sm text-red-700">We couldn&apos;t load your machines. Refresh the page to try again.</p>;
  if (state.length === 0) return <p className="mt-3 text-sm text-gray-600">You haven&apos;t listed a machine yet.</p>;
  return (
    <>
      <ul className="mt-2 divide-y divide-gray-100">{state.map((l) => <Row key={l.id} l={l} />)}</ul>
      <p className="mt-2 border-t border-gray-100 pt-4 text-sm text-gray-600">Need to change or remove a listing? Call us at <a href="tel:+18888511462" className="font-semibold text-green-dark hover:underline">(888) 851-1462</a>.</p>
    </>
  );
}

export default function MyMachines() {
  const [state, setState] = useState<State>("loading");
  useEffect(() => {
    let live = true;
    load().then((s) => live && setState(s));
    return () => { live = false; };
  }, []);
  return (
    <section id="machines" className="mb-8 scroll-mt-20 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6" aria-labelledby="my-machines-title" data-testid="my-machines">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="my-machines-title" className="text-lg font-bold text-navy">My machines</h2>
        <Link href="/vending-trader/sell" className="inline-flex min-h-11 items-center text-sm font-semibold text-green-dark hover:underline">Sell a machine</Link>
      </div>
      <Body state={state} />
    </section>
  );
}

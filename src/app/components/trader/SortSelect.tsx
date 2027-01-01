"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SORTS, browseHref, parseFilters, withFilters, type TraderFilters } from "@/lib/vendingTrader/filters";
import { FIELD } from "./styles";

/** Sorting applies as soon as it changes and starts again on page 1. */
export default function SortSelect({ filters, scope = "phone" }: { filters: TraderFilters; scope?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // Follows the URL (back and forward included) except while a change loads.
  const [chosen, setChosen] = useState({ from: filters.sort, to: filters.sort });
  const value = chosen.from === filters.sort ? chosen.to : filters.sort;
  const change = (sort: string) => {
    const next = withFilters(filters, { sort: parseFilters({ sort }).sort });
    setChosen({ from: filters.sort, to: next.sort });
    start(() => router.push(browseHref(next)));
  };
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={`${scope}-sort`} className="sr-only whitespace-nowrap text-sm font-semibold text-navy lg:not-sr-only lg:whitespace-nowrap">Sort by</label>
      <select id={`${scope}-sort`} value={value} onChange={(e) => change(e.target.value)} aria-busy={pending} className={FIELD}>
        {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </div>
  );
}

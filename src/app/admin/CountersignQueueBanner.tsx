"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileSignature } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";
import type { CountersignQueue } from "@/lib/agreements/countersignQueue";

/**
 * Admin panel banner: every agreement waiting for the company's signature,
 * with a link to the queue it is signed in. Hidden when nothing is waiting
 * or the counts cannot be loaded.
 */
export default function CountersignQueueBanner() {
  const [queues, setQueues] = useState<CountersignQueue[]>([]);

  useEffect(() => {
    let cancelled = false;
    createBrowserClient()
      .auth.getSession()
      .then(async ({ data: { session } }) => {
        if (!session?.access_token) return;
        const res = await fetch("/api/admin/agreements/countersign-queue", {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!res.ok || cancelled) return;
        const body = (await res.json()) as { queues?: CountersignQueue[] };
        if (!cancelled) setQueues(body.queues ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const waiting = queues.filter((q) => q.count > 0);
  if (waiting.length === 0) return null;
  const total = waiting.reduce((sum, q) => sum + q.count, 0);

  return (
    <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4" data-testid="countersign-queue-banner">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <FileSignature className="h-4 w-4" />
        {total} {total === 1 ? "agreement needs" : "agreements need"} the company&apos;s countersignature
      </p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {waiting.map((q) => (
          <li key={q.key}>
            <Link
              href={q.href}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              {q.label}
              <span className="rounded-full bg-amber-600 px-2 py-0.5 text-xs font-semibold text-white">{q.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

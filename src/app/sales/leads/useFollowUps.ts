"use client";

import { useCallback, useEffect, useState } from "react";
import type { SalesLead } from "@/lib/salesTypes";
import { followUpQuery, localFollowUpWindow, startOfLocalDay, type FollowUpResponse } from "@/lib/sales/followUps";

export type FollowUpData = FollowUpResponse<SalesLead> & { dayStart: Date };

/**
 * Loads the caller's follow-up queue for their own local day. `refreshKey`
 * reloads it when the page's lead list changes; `reload` does so on demand.
 */
export function useFollowUps(token: string, refreshKey?: unknown) {
  const [data, setData] = useState<FollowUpData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const load = async () => {
      const now = new Date();
      try {
        const res = await fetch(`/api/sales/leads/follow-ups?${followUpQuery(localFollowUpWindow(now))}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(body.error || "Could not load follow-ups");
          return;
        }
        setError(null);
        setData({ ...(body as FollowUpResponse<SalesLead>), dayStart: startOfLocalDay(now) });
      } catch {
        if (!cancelled) setError("Could not load follow-ups");
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [token, refreshKey, version]);

  return { data, error, reload };
}

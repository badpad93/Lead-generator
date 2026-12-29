"use client";

import { useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase";
import type { AccountProfile } from "@/lib/accountPrefill";

/**
 * The signed-in person's saved contact details (from /api/auth/me), or
 * null while loading, when signed out, or on any error. `onLoad` runs once
 * with it (to prefill blank fields). Read-only: nothing is written back.
 */
export function useAccountProfile(onLoad?: (profile: AccountProfile) => void): AccountProfile | null {
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const loaded = useRef(onLoad);
  useEffect(() => {
    loaded.current = onLoad;
  });
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data } = await createBrowserClient().auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok || cancelled) return;
      const p = (await res.json()) as AccountProfile;
      setProfile(p);
      loaded.current?.(p);
    }
    load().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return profile;
}

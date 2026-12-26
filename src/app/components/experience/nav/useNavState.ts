"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@/lib/supabase";
import type { Navigation } from "@/lib/capabilities/navigation";

export interface SignedInNav {
  navigation: Navigation;
  name: string;
  email: string;
  kind: string;
}

/** loading → guest | signed-in (with server-resolved navigation). */
export type NavState = { status: "loading" } | { status: "guest" } | { status: "signed-in"; data: SignedInNav | null };

async function loadExperience(token: string): Promise<SignedInNav | null> {
  try {
    const res = await fetch("/api/account/experience", { headers: { Authorization: `Bearer ${token}` } });
    return res.ok ? ((await res.json()) as SignedInNav) : null;
  } catch {
    return null;
  }
}

export function useNavState(): NavState {
  const [state, setState] = useState<NavState>({ status: "loading" });
  useEffect(() => {
    const supabase = createBrowserClient();
    let cancelled = false;
    const apply = async (token: string | null) => {
      if (!token) return !cancelled && setState({ status: "guest" });
      const data = await loadExperience(token);
      if (!cancelled) setState({ status: "signed-in", data });
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session?.access_token ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") apply(session?.access_token ?? null);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);
  return state;
}

/** Sign out, then return to the public homepage. */
export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  return async () => {
    await createBrowserClient().auth.signOut();
    router.replace("/");
    router.refresh();
  };
}

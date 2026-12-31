"use client";

import { useEffect, useState } from "react";
import { afterSignIn } from "@/lib/experience/onboardingGate";
import { safeRedirectPath } from "@/lib/safeRedirect";
import { createBrowserClient } from "@/lib/supabase";

type Invite = (accessToken: string) => Promise<string | null>;

async function destinationForSession(requested: string, consumeInvite: Invite): Promise<string | null> {
  const client = createBrowserClient();
  const { data: { session } } = await client.auth.getSession();
  if (!session?.user) return null;
  // Invitations first (they make the account a storefront customer).
  const invite = await consumeInvite(session.access_token);
  if (invite) return invite;
  const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${session.access_token}` } });
  const profile = res.ok ? await res.json() : null;
  return afterSignIn(session.user, profile, requested);
}

/**
 * Someone already signed in who opens /login goes on to their destination.
 * S4-01E: contact completion is no longer handled here; the proxy sends an
 * incomplete account to /complete-account when it opens a protected page.
 */
export function useSessionRestore(redirect: string | null, consumeInvite: Invite) {
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let cancelled = false;
    destinationForSession(safeRedirectPath(redirect), consumeInvite)
      .then((href) => {
        if (cancelled) return;
        if (href) window.location.replace(href);
        else setChecking(false);
      })
      .catch(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [redirect, consumeInvite]);
  return { checking };
}

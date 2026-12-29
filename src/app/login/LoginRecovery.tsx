"use client";

import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import OAuthContact, { type ContactStep } from "@/app/signup/OAuthContact";
import { afterSignIn } from "@/lib/experience/onboardingGate";
import { safeRedirectPath } from "@/lib/safeRedirect";
import { isNativeContactRecoveryUser, needsNativeSignupContact, type SignupContact } from "@/lib/signupContact";
import { createBrowserClient } from "@/lib/supabase";
import { readIntent } from "@/lib/experience/returnPath";
import { wizardCopy } from "@/lib/experience/wizardCopy";

type Profile = Partial<SignupContact> & { role?: string | null; storefront_tenant_id?: string | null };
type Recovery = { kind: "contact"; step: ContactStep } | { kind: "error" };
type Outcome = Recovery | { kind: "redirect"; href: string } | { kind: "signed-out" };
type Invite = (token: string) => Promise<string | null>;

function nativeReturnPath(requested: string): string {
  const path = new URL(requested, window.location.origin).pathname.replace(/\/+$/, "");
  return ["/login", "/signup", "/join"].includes(path) ? "/dashboard" : requested;
}

function nativeOutcome(user: User, session: Session, profile: Profile | null, requested: string): Outcome {
  if (!profile || typeof profile.role !== "string" || !user.email) return { kind: "error" };
  const href = afterSignIn(user, profile, nativeReturnPath(requested));
  if (!needsNativeSignupContact(profile)) return { kind: "redirect", href };
  return {
    kind: "contact",
    step: {
      email: user.email,
      initial: profile,
      done: { line: wizardCopy(readIntent({ next: requested })).done, href },
      async save(contact) {
        const saved = await fetch("/api/auth/signup-lead", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify(contact),
        });
        if (!saved.ok) throw new Error("Save failed");
        window.location.href = href;
      },
    },
  };
}

async function loadProfile(session: Session): Promise<Profile | null> {
  const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${session.access_token}` } });
  return res.ok ? await res.json() : null;
}

async function profileOutcome(client: ReturnType<typeof createBrowserClient>, session: Session, requested: string): Promise<Outcome> {
  // Verify the current identity, not just the browser's cached session.
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user || user.id !== session.user.id) return { kind: "error" };
  const native = isNativeContactRecoveryUser(user);
  try {
    const profile = await loadProfile(session);
    if (native) return nativeOutcome(user, session, profile, requested);
    return { kind: "redirect", href: afterSignIn(user, profile, requested) };
  } catch {
    return native ? { kind: "error" } : { kind: "redirect", href: requested };
  }
}

async function restoreSession(requested: string, consumeInvite: Invite): Promise<Outcome> {
  const client = createBrowserClient();
  const { data: { session }, error } = await client.auth.getSession();
  if (error) return { kind: "error" };
  if (!session?.user) return { kind: "signed-out" };
  // Existing invite handling must run before testing profile completeness.
  const invite = await consumeInvite(session.access_token);
  if (invite) return { kind: "redirect", href: invite };
  return profileOutcome(client, session, requested);
}

export function useLoginRecovery(redirect: string | null, consumeInvite: Invite) {
  const [checking, setChecking] = useState(true);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  useEffect(() => {
    let cancelled = false;
    restoreSession(safeRedirectPath(redirect), consumeInvite).then((outcome) => {
      if (cancelled) return;
      switch (outcome.kind) {
        case "redirect": window.location.href = outcome.href; break;
        case "signed-out": setChecking(false); break;
        default: setRecovery(outcome);
      }
    }).catch(() => { if (!cancelled) setRecovery({ kind: "error" }); });
    return () => { cancelled = true; };
  }, [redirect, consumeInvite]);
  return { checking, recovery };
}

export function LoginRecovery({ result }: { result: Recovery }) {
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  async function signOut() {
    setSigningOut(true);
    setSignOutError(false);
    try {
      const { error } = await createBrowserClient().auth.signOut();
      if (error) throw error;
      window.location.replace("/login");
    } catch {
      setSigningOut(false);
      setSignOutError(true);
    }
  }
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      {result.kind === "contact" ? <OAuthContact {...result.step} /> : (
        <div role="alert" className="space-y-4 text-center">
          <p>Unable to load your account details. Please try again.</p>
          <button type="button" className="underline" onClick={() => window.location.reload()}>Retry</button>
        </div>
      )}
      {signOutError && <p role="alert" className="text-center text-red-700">Unable to sign out. Please try again.</p>}
      <button type="button" disabled={signingOut} className="block mx-auto mt-4 text-sm underline" onClick={signOut}>
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}

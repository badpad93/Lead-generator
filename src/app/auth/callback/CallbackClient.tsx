"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";
import { consumeRedirectAfterLogin, consumeAuthFlow } from "@/lib/auth";
import AuthBrandHeader from "@/app/components/AuthBrandHeader";
import AllSet from "@/app/signup/wizard/AllSet";
import { consumeStoredIntent, readIntent, safeDestination } from "@/lib/experience/returnPath";
import { afterSignIn } from "@/lib/experience/onboardingGate";
import { wizardCopy } from "@/lib/experience/wizardCopy";
import type { AuthBrand } from "@/lib/storefrontAuthContext";
import { authErrorFrom, establishSession, inviteDestination, isRegistrationRequired, loadProfile, registrationRequiredHref } from "./callbackSteps";

type Done = { line: string; href: string };

/** Leave for /login with the message after a short pause (so it can be read). */
function failTo(message: string, setError: (m: string) => void) {
  setError(message);
  setTimeout(() => window.location.replace(`/login?error=${encodeURIComponent(message)}`), 2000);
}

/**
 * /auth/callback: finishes every sign-in (native Google/Microsoft OAuth,
 * the server sign-in links for registration and Yahoo, email links).
 * S4-01E: it never creates or completes contact details. A first-time
 * social sign-in refused by the account creation hook goes to
 * registration Step 1 with the destination kept, and a new server-side
 * registration (?flow=registered) shows "You're All Set!" on its way to
 * the original destination.
 */
function CallbackContent({ initialBrand }: { initialBrand: AuthBrand | null }) {
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function handleCallback() {
      const flow = searchParams.get("flow") || consumeAuthFlow() || "login";
      const urlError = authErrorFrom(searchParams, window.location.hash);
      if (urlError && isRegistrationRequired(urlError)) {
        window.location.replace(registrationRequiredHref(consumeRedirectAfterLogin(), searchParams.get("storefront")));
        return;
      }
      if (urlError) return failTo(urlError, setError);

      // Password recovery tokens must land on /reset-password (never a session here).
      if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") {
        window.location.replace(`/reset-password${window.location.hash}`);
        return;
      }

      const session = await establishSession(createBrowserClient(), searchParams.get("code")).catch((e: Error) => {
        failTo(e.message, setError);
        return undefined;
      });
      if (cancelled || session === undefined) return;
      if (!session) return failTo("Failed to complete sign-in. Please try again.", setError);

      const profile = await loadProfile(session);
      const invite = await inviteDestination(session, profile);
      if (cancelled) return;
      if (invite) {
        window.location.replace(invite);
        return;
      }

      const saved = consumeRedirectAfterLogin();
      const stored = consumeStoredIntent();
      const metaIntent = session.user.user_metadata?.signup_intent;
      const destination = safeDestination(searchParams.get("next")) || saved || stored.next || "/dashboard";
      const href = afterSignIn(session.user, profile, destination, stored.intent ?? readIntent({ intent: metaIntent }).intent);
      if (flow === "registered") {
        setDone({ line: wizardCopy(readIntent({ intent: metaIntent, next: destination })).done, href });
        return;
      }
      window.location.replace(href);
    }

    handleCallback();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  if (done) {
    return (
      <div className="flex min-h-[calc(100vh-160px)] items-start justify-center px-4 py-8 sm:items-center sm:py-14">
        <div className="w-full max-w-lg rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8">
          <AllSet line={done.line} href={done.href} redirect />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-[calc(100vh-160px)] flex flex-col items-center justify-center px-4">
        <AuthBrandHeader brand={initialBrand} />
        <div className="text-center">
          <p className="text-red-600 mb-2">{error}</p>
          <p className="text-black-primary/50 text-sm">Redirecting to login...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-160px)] flex flex-col items-center justify-center px-4">
      <AuthBrandHeader brand={initialBrand} />
      <div className="text-center">
        <Loader2 className="w-8 h-8 animate-spin text-green-primary mx-auto mb-4" />
        <p className="text-black-primary font-medium">Signing you in...</p>
        <p className="text-black-primary/50 text-sm mt-1">Please wait while we complete authentication.</p>
      </div>
    </div>
  );
}

export default function CallbackClient({ initialBrand }: { initialBrand: AuthBrand | null }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-[calc(100vh-160px)] flex flex-col items-center justify-center px-4">
          <AuthBrandHeader brand={initialBrand} />
          <div className="text-center">
            <Loader2 className="w-8 h-8 animate-spin text-green-primary mx-auto mb-4" />
            <p className="text-black-primary font-medium">Signing you in...</p>
          </div>
        </div>
      }
    >
      <CallbackContent initialBrand={initialBrand} />
    </Suspense>
  );
}

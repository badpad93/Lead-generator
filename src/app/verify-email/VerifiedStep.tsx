"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";
import { readIntent } from "@/lib/experience/returnPath";
import { wizardCopy } from "@/lib/experience/wizardCopy";
import AllSet from "@/app/signup/wizard/AllSet";
import WizardProgress from "@/app/signup/wizard/WizardProgress";

/**
 * After the verification link: the account is ready. Signed in already (in
 * this browser) → "You're All Set!" and straight on to the destination.
 * Otherwise one sign-in, which returns them to the destination saved on the
 * account at signup (re-checked: same-origin, never an auth screen).
 */
export default function VerifiedStep({ email, next }: { email: string; next: string | null }) {
  const intent = readIntent({ next });
  const copy = wizardCopy(intent);
  const target = intent.next ?? "/welcome";
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    createBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        const current = data.session?.user?.email?.toLowerCase();
        if (current && current === email.toLowerCase()) setSignedIn(true);
      })
      .catch(() => {});
  }, [email]);

  if (signedIn) return <AllSet line={copy.done} href={target} redirect />;
  return (
    <div data-testid="wizard-verified" data-topic={copy.topic}>
      <WizardProgress step="done" />
      <CheckCircle2 className="mb-4 h-12 w-12 text-green-primary" aria-hidden="true" />
      <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">Your email is confirmed</h1>
      <p className="mt-2 text-gray-600">
        You&apos;re all set. Sign in and we&apos;ll take you straight to {copy.destination}.
      </p>
      <Link
        href={`/login?redirect=${encodeURIComponent(target)}`}
        className="mt-6 flex min-h-12 w-full items-center justify-center rounded-xl bg-green-primary px-4 py-3.5 font-semibold text-navy hover:bg-green-hover"
      >
        Sign In
      </Link>
    </div>
  );
}

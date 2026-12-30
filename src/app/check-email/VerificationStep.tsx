"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Mail } from "lucide-react";
import { pendingEmail } from "@/lib/experience/signupHandoff";
import { readIntent } from "@/lib/experience/returnPath";
import { wizardCopy } from "@/lib/experience/wizardCopy";
import WizardProgress from "@/app/signup/wizard/WizardProgress";

const noSubscribe = () => () => {};

/**
 * After an email signup (step 2): the address still has to be confirmed, so
 * this says so plainly (the account is not ready yet) and keeps the
 * destination for after confirmation. The address comes from this tab's
 * session storage, or the older ?email= link.
 */
export default function VerificationStep({ nextParam, emailParam }: { nextParam: string | null; emailParam: string }) {
  const stored = useSyncExternalStore(noSubscribe, pendingEmail, () => "");
  const email = emailParam || stored;
  const intent = readIntent({ next: nextParam });
  const copy = wizardCopy(intent);
  const loginHref = intent.next ? `/login?redirect=${encodeURIComponent(intent.next)}` : "/login";
  const resendHref = email ? `/resend-verification?email=${encodeURIComponent(email)}` : "/resend-verification";
  return (
    <div className="flex min-h-[calc(100vh-160px)] items-start justify-center px-4 py-8 sm:items-center sm:py-14">
      <div className="w-full max-w-md rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8" data-testid="wizard-verify" data-topic={copy.topic}>
        <WizardProgress step={2} />
        <span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-green-50">
          <Mail className="h-6 w-6 text-green-primary" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">Check your email</h1>
        <p className="mt-2 text-gray-600">
          We&apos;ve sent a verification link to {email ? <strong className="break-words text-navy">{email}</strong> : "your inbox"}. Confirm your
          address to finish creating your account.
        </p>
        <p className="mt-3 text-gray-600" data-testid="wizard-verify-next">
          Then sign in and we&apos;ll take you straight to {copy.destination}.
        </p>
        <div className="mt-6 space-y-3">
          <Link
            href={resendHref}
            className="flex min-h-12 w-full items-center justify-center rounded-xl border border-gray-300 px-4 py-3 font-semibold text-navy hover:bg-gray-50"
          >
            Resend verification email
          </Link>
          <Link href={loginHref} className="flex min-h-11 w-full items-center justify-center text-sm font-medium text-gray-600 hover:text-navy">
            Already confirmed? Sign in
          </Link>
        </div>
        <p className="mt-4 text-center text-xs text-gray-500">Didn&apos;t get the email? Check your spam folder.</p>
      </div>
    </div>
  );
}

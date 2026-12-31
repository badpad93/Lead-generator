"use client";

import { useEffect } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import WizardProgress from "./WizardProgress";
import StepHeading from "./StepHeading";

/**
 * "You're All Set!", once the account exists with its contact details. With
 * `redirect` it sends the person on at once (no timer); the link is the
 * fallback if navigation is blocked or slow.
 */
export default function AllSet({ line, href, redirect = false }: { line: string; href: string; redirect?: boolean }) {
  useEffect(() => {
    if (redirect) window.location.replace(href);
  }, [redirect, href]);
  return (
    <div data-testid="wizard-all-set">
      <WizardProgress step="done" />
      <CheckCircle2 className="mb-4 h-12 w-12 text-green-primary" aria-hidden="true" />
      <StepHeading title="You're All Set!" lead={line} focus />
      <p className="flex items-center gap-2 text-sm text-gray-600" role="status">
        <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
        Taking you there now…
      </p>
      <a
        href={href}
        className="mt-6 flex min-h-12 w-full items-center justify-center rounded-xl bg-green-primary px-4 py-3.5 font-semibold text-navy hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary"
      >
        Continue
      </a>
    </div>
  );
}

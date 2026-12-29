"use client";

import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { contactIssues, type ContactIssue, type SignupContact } from "@/lib/signupContact";
import { issueFor } from "@/lib/experience/wizardSteps";
import StepHeading from "./StepHeading";
import WizardField from "./WizardField";

type Field = keyof SignupContact;

const FIELDS: Array<{ key: Field; label: string; autoComplete: string; type?: string; inputMode?: "tel" | "numeric" | "text"; half?: boolean }> = [
  { key: "phone", label: "Phone number", autoComplete: "tel", type: "tel", inputMode: "tel" },
  { key: "address", label: "Street address", autoComplete: "address-line1" },
  { key: "city", label: "City", autoComplete: "address-level2" },
  { key: "state", label: "State", autoComplete: "address-level1", half: true },
  { key: "zip", label: "ZIP code", autoComplete: "postal-code", inputMode: "numeric", half: true },
];

interface Props {
  value: SignupContact;
  issues: ContactIssue[];
  busy: boolean;
  focusHeading: boolean;
  submitLabel: string;
  busyLabel?: string;
  /** Shown above the fields, e.g. "Signed in as …" for a provider account. */
  note?: React.ReactNode;
  error?: React.ReactNode;
  onChange: (field: Field, value: string) => void;
  onIssues: (issues: ContactIssue[]) => void;
  onSubmit: () => void;
  onBack?: () => void;
  consent?: boolean;
  /** False when the phone was already asked for (step 1 of email signup). */
  withPhone?: boolean;
}

function Actions({ busy, submitLabel, busyLabel, onBack }: Pick<Props, "busy" | "submitLabel" | "busyLabel" | "onBack">) {
  return (
    <div className="flex flex-col-reverse gap-3 pt-2 min-[400px]:flex-row">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-gray-300 px-5 py-3 font-semibold text-navy hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary disabled:opacity-60"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
      )}
      <button
        type="submit"
        disabled={busy}
        className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-green-primary px-4 py-3.5 text-base font-semibold text-navy transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy && <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden="true" />}
        {busy ? (busyLabel ?? "Saving…") : submitLabel}
      </button>
    </div>
  );
}

/**
 * Step 2, "Tell Us a Little About Yourself": the contact fields every
 * account needs (the server checks the same rules). Used for email signup,
 * where the phone is already asked on step 1, and to complete a
 * Google/Microsoft account, which skips step 1 and so asks all five here.
 */
export default function ContactStep(props: Props) {
  const { value, issues, busy, focusHeading, note, error, onChange, onIssues, onSubmit, consent, withPhone = true } = props;
  const fields = withPhone ? FIELDS : FIELDS.filter((f) => f.key !== "phone");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = contactIssues(value).filter((i) => fields.some((f) => f.key === i.field));
    onIssues(found);
    if (found.length) document.getElementById(found[0].field)?.focus();
    else onSubmit();
  }

  return (
    <>
      <StepHeading
        title="Tell Us a Little About Yourself"
        lead="Complete your contact information so we can personalize your experience and help you get started."
        focus={focusHeading}
      />
      {note}
      <form onSubmit={submit} noValidate className="grid grid-cols-2 gap-4 sm:gap-3" data-testid="wizard-contact">
        {fields.map((f) => (
          <WizardField
            key={f.key}
            id={f.key}
            label={f.label}
            type={f.type ?? "text"}
            inputMode={f.inputMode}
            autoComplete={f.autoComplete}
            className={f.half ? "col-span-2 min-[360px]:col-span-1" : "col-span-2"}
            value={value[f.key]}
            error={issueFor(issues, f.key)}
            disabled={busy}
            onChange={(e) => onChange(f.key, e.target.value)}
          />
        ))}
        {error && (
          <div role="alert" className="col-span-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}
        <div className="col-span-2">
          <Actions {...props} />
        </div>
      </form>
      {consent && (
        <p className="mt-5 text-center text-xs leading-relaxed text-gray-500">
          By creating an account you agree to our{" "}
          <Link href="/eula" className="underline hover:text-navy">Terms of Service</Link> and{" "}
          <Link href="/privacy-policy" className="underline hover:text-navy">Privacy Policy</Link>. We&apos;ll email you a link to verify your address.
        </p>
      )}
    </>
  );
}

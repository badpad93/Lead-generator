"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { contactFieldIssues, type ContactField, type ContactFieldIssue, type RegistrationContact } from "@/lib/registration/contactRules";
import { issueFor } from "@/lib/experience/wizardSteps";
import StepHeading from "./StepHeading";
import WizardField from "./WizardField";
import StateSelect from "./StateSelect";

type InputSpec = {
  key: Exclude<ContactField, "state">;
  label: string;
  autoComplete: string;
  className: string;
  type?: string;
  inputMode?: "tel" | "numeric" | "text";
  autoCapitalize?: string;
};

/** Desktop rows: First | Last, Phone, Street, City | State | ZIP. Phones stack them. */
const TOP: InputSpec[] = [
  { key: "firstName", label: "First Name", autoComplete: "given-name", autoCapitalize: "words", className: "col-span-12 min-[400px]:col-span-6" },
  { key: "lastName", label: "Last Name", autoComplete: "family-name", autoCapitalize: "words", className: "col-span-12 min-[400px]:col-span-6" },
  { key: "phone", label: "Phone Number", autoComplete: "tel", type: "tel", inputMode: "tel", className: "col-span-12" },
  { key: "address", label: "Street Address", autoComplete: "address-line1", className: "col-span-12" },
  { key: "city", label: "City", autoComplete: "address-level2", autoCapitalize: "words", className: "col-span-12 sm:col-span-5" },
];
const ZIP: InputSpec = { key: "zip", label: "ZIP Code", autoComplete: "postal-code", inputMode: "numeric", className: "col-span-5 sm:col-span-3" };

interface Props {
  value: RegistrationContact;
  issues: ContactFieldIssue[];
  busy: boolean;
  focusHeading: boolean;
  title: string;
  lead: string;
  submitLabel: string;
  busyLabel: string;
  error?: React.ReactNode;
  /** Above the fields, e.g. the account the details belong to. */
  note?: React.ReactNode;
  /** Below the form: sign-in link, privacy line, sign-out. */
  footer?: React.ReactNode;
  testId?: string;
  /** "Continue →" on the registration step. */
  arrow?: boolean;
  onChange: (field: ContactField, value: string) => void;
  onIssues: (issues: ContactFieldIssue[]) => void;
  onSubmit: () => void;
}

const FIELD_ID: Record<ContactField, string> = {
  firstName: "first-name", lastName: "last-name", phone: "phone", address: "address", city: "city", state: "state", zip: "zip",
};

/**
 * The seven contact fields every standard account needs (the server checks
 * the same rules). S4-01E Step 1 "Let's Get Started", and the
 * "Complete Your Account" page for an existing account.
 */
export default function ContactStep(props: Props) {
  const { value, issues, busy, focusHeading, title, lead, submitLabel, busyLabel, error, note, footer, testId, arrow, onChange, onIssues, onSubmit } = props;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = contactFieldIssues(value);
    onIssues(found);
    if (found.length) document.getElementById(FIELD_ID[found[0].field])?.focus();
    else onSubmit();
  }

  const input = (f: InputSpec) => (
    <WizardField
      key={f.key}
      id={FIELD_ID[f.key]}
      name={FIELD_ID[f.key]}
      label={f.label}
      type={f.type ?? "text"}
      inputMode={f.inputMode}
      autoComplete={f.autoComplete}
      autoCapitalize={f.autoCapitalize}
      className={f.className}
      value={value[f.key]}
      error={issueFor(issues, f.key)}
      disabled={busy}
      onChange={(e) => onChange(f.key, e.target.value)}
    />
  );

  return (
    <>
      <StepHeading title={title} lead={lead} focus={focusHeading} />
      {note}
      <form onSubmit={submit} noValidate className="grid grid-cols-12 gap-x-3 gap-y-4" data-testid={testId ?? "wizard-contact"}>
        {TOP.map(input)}
        <StateSelect
          id={FIELD_ID.state}
          className="col-span-7 sm:col-span-4"
          value={value.state}
          error={issueFor(issues, "state")}
          disabled={busy}
          onChange={(v) => onChange("state", v)}
        />
        {input(ZIP)}
        {error && (
          <div role="alert" className="col-span-12 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}
        <button
          type="submit"
          disabled={busy}
          className="col-span-12 mt-1 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-green-primary px-4 py-3.5 text-base font-semibold text-navy transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy && <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden="true" />}
          {busy ? busyLabel : submitLabel}
          {arrow && !busy && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
        </button>
      </form>
      {footer}
    </>
  );
}

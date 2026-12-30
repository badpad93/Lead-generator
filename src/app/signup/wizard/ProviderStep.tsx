"use client";

import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import type { ProviderId } from "@/lib/registration/oidcProviders";
import { fullNameOf, type RegistrationContact } from "@/lib/registration/contactRules";
import { accountIssues, issueFor, PASSWORD_MIN_LENGTH, type AccountField, type AccountFields, type FieldIssue } from "@/lib/experience/wizardSteps";
import StepHeading from "./StepHeading";
import WizardField, { PasswordField } from "./WizardField";
import { EmailMark, GoogleMark, MicrosoftMark, YahooMark } from "./ProviderMarks";

export type SignInChoice = ProviderId | "email";

/** Brief order: Google, Yahoo, Microsoft, Email. */
const CHOICES: Array<{ id: SignInChoice; label: string; Mark: () => React.ReactElement }> = [
  { id: "google", label: "Google", Mark: GoogleMark },
  { id: "yahoo", label: "Yahoo", Mark: YahooMark },
  { id: "microsoft", label: "Microsoft", Mark: MicrosoftMark },
  { id: "email", label: "Email", Mark: EmailMark },
];

const BUTTON =
  "flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-gray-300 bg-white px-4 py-3 text-base font-semibold text-gray-800 shadow-sm transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary disabled:cursor-not-allowed disabled:opacity-60";

interface Props {
  contact: RegistrationContact;
  /** Providers this deployment can run (credentials configured). */
  available: Record<ProviderId, boolean>;
  busy: SignInChoice | null;
  emailOpen: boolean;
  credentials: AccountFields;
  issues: FieldIssue<AccountField>[];
  error: React.ReactNode;
  focusHeading: boolean;
  onChoose: (choice: SignInChoice) => void;
  onCredentials: (field: AccountField, value: string) => void;
  onIssues: (issues: FieldIssue<AccountField>[]) => void;
  onCreate: () => void;
  onBack: () => void;
}

function Summary({ contact, onEdit, disabled }: { contact: RegistrationContact; onEdit: () => void; disabled: boolean }) {
  return (
    <div className="mb-6 flex items-start justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm" data-testid="wizard-contact-summary">
      <div className="min-w-0 text-gray-700">
        <p className="font-semibold text-navy">{fullNameOf(contact)}</p>
        <p className="truncate">{contact.phone}</p>
        <p className="truncate">{`${contact.address}, ${contact.city}, ${contact.state} ${contact.zip}`}</p>
      </div>
      <button type="button" onClick={onEdit} disabled={disabled} className="shrink-0 font-semibold text-green-dark underline-offset-2 hover:underline">
        Edit
      </button>
    </div>
  );
}

function EmailForm(props: Pick<Props, "credentials" | "issues" | "busy" | "onCredentials" | "onIssues" | "onCreate">) {
  const { credentials, issues, busy, onCredentials, onIssues, onCreate } = props;
  const field = (name: AccountField) => ({
    value: credentials[name],
    error: issueFor(issues, name),
    disabled: !!busy,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onCredentials(name, e.target.value),
  });
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = accountIssues(credentials);
    onIssues(found);
    if (found.length) document.getElementById(`signup-${found[0].field}`)?.focus();
    else onCreate();
  }
  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-4 rounded-xl border border-gray-200 p-4" data-testid="wizard-email-form">
      <WizardField id="signup-email" label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" {...field("email")} />
      <PasswordField id="signup-password" label="Password" autoComplete="new-password" hint={`At least ${PASSWORD_MIN_LENGTH} characters`} {...field("password")} />
      <button
        type="submit"
        disabled={!!busy}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-primary px-4 py-3.5 text-base font-semibold text-navy transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy === "email" && <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden="true" />}
        {busy === "email" ? "Creating your account…" : "Create My Free Account"}
      </button>
      <p className="text-center text-xs leading-relaxed text-gray-500">
        By creating an account you agree to our{" "}
        <Link href="/eula" className="underline hover:text-navy">Terms of Service</Link> and{" "}
        <Link href="/privacy-policy" className="underline hover:text-navy">Privacy Policy</Link>. We&apos;ll email you a link to verify your address.
      </p>
    </form>
  );
}

/** S4-01E Step 2, "Create Your Free Account": how to sign in. Contact details are never asked again. */
export default function ProviderStep(props: Props) {
  const { contact, available, busy, emailOpen, error, focusHeading, onChoose, onBack } = props;
  const choices = CHOICES.filter((c) => c.id === "email" || available[c.id]);
  return (
    <>
      <StepHeading title="Create Your Free Account" lead="Choose how you'd like to sign in to Vending Connector." focus={focusHeading} />
      <Summary contact={contact} onEdit={onBack} disabled={!!busy} />
      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}
      <div className="space-y-3" data-testid="wizard-providers">
        {choices.map(({ id, label, Mark }) => (
          <button key={id} type="button" className={BUTTON} disabled={!!busy} aria-expanded={id === "email" ? emailOpen : undefined} onClick={() => onChoose(id)} data-testid={`signup-with-${id}`}>
            {busy === id && id !== "email" ? <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden="true" /> : <Mark />}
            Continue with {label}
          </button>
        ))}
      </div>
      {emailOpen && <EmailForm {...props} />}
      <button
        type="button"
        onClick={onBack}
        disabled={!!busy}
        className="mt-6 flex min-h-11 items-center gap-2 rounded-xl px-2 font-semibold text-navy hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary disabled:opacity-60"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back
      </button>
    </>
  );
}

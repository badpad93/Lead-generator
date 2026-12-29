"use client";

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import type { WizardCopy } from "@/lib/experience/wizardCopy";
import { accountIssues, issueFor, PASSWORD_MIN_LENGTH, type AccountField, type AccountFields, type FieldIssue } from "@/lib/experience/wizardSteps";
import OAuthButtons, { type OAuthProvider } from "../OAuthButtons";
import StepHeading from "./StepHeading";
import WizardField, { PasswordField } from "./WizardField";

interface Props {
  copy: WizardCopy;
  benefits: string[];
  value: AccountFields;
  issues: FieldIssue<AccountField>[];
  busy: OAuthProvider | "email" | null;
  focusHeading: boolean;
  loginHref: string;
  onChange: (field: AccountField, value: string) => void;
  onIssues: (issues: FieldIssue<AccountField>[]) => void;
  onContinue: () => void;
  onOAuth: (provider: OAuthProvider) => void;
}

const FIELD_IDS: Record<AccountField, string> = { firstName: "first-name", lastName: "last-name", email: "email", phone: "phone", password: "password" };

function Benefits({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="-mt-2 mb-6 space-y-2" data-testid="join-benefits">
      {items.map((b) => (
        <li key={b} className="flex gap-2 text-sm text-navy">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-primary" aria-hidden="true" />
          {b}
        </li>
      ))}
    </ul>
  );
}

function Divider() {
  return (
    <div className="relative my-6">
      <div className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-gray-200" />
      </div>
      <div className="relative flex justify-center">
        <span className="bg-white px-3 text-xs text-gray-500">or</span>
      </div>
    </div>
  );
}

/** Step 1, "Let's Get Started": name, email, phone and password, checked here only. */
export default function AccountStep({ copy, benefits, value, issues, busy, focusHeading, loginHref, onChange, onIssues, onContinue, onOAuth }: Props) {
  const field = (name: AccountField) => ({
    value: value[name],
    error: issueFor(issues, name),
    disabled: !!busy,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(name, e.target.value),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = accountIssues(value);
    onIssues(found);
    if (found.length) document.getElementById(FIELD_IDS[found[0].field])?.focus();
    else onContinue();
  }

  return (
    <>
      <StepHeading title="Let's Get Started" lead={copy.lead} focus={focusHeading} />
      <Benefits items={benefits} />
      <form onSubmit={submit} noValidate className="space-y-4" data-testid="wizard-account">
        <div className="grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 min-[360px]:gap-3">
          <WizardField id="first-name" label="First name" autoComplete="given-name" autoCapitalize="words" {...field("firstName")} />
          <WizardField id="last-name" label="Last name" autoComplete="family-name" autoCapitalize="words" {...field("lastName")} />
        </div>
        <WizardField id="email" label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" {...field("email")} />
        <WizardField id="phone" label="Phone number" type="tel" inputMode="tel" autoComplete="tel" {...field("phone")} />
        <PasswordField id="password" label="Password" autoComplete="new-password" hint={`At least ${PASSWORD_MIN_LENGTH} characters`} {...field("password")} />
        <button
          type="submit"
          disabled={!!busy}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-primary px-4 py-3.5 text-base font-semibold text-navy transition-colors hover:bg-green-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          Continue
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </form>
      <Divider />
      <OAuthButtons busy={busy} onSelect={onOAuth} />
      <p className="mt-6 text-center text-sm text-gray-600">
        Already have an account?{" "}
        <Link href={loginHref} className="font-semibold text-green-dark hover:underline" data-testid="wizard-signin">
          Sign in
        </Link>
      </p>
      <p className="mt-4 text-center text-xs leading-relaxed text-gray-500">
        By continuing you agree to our{" "}
        <Link href="/eula" className="underline hover:text-navy">Terms of Service</Link> and{" "}
        <Link href="/privacy-policy" className="underline hover:text-navy">Privacy Policy</Link>.
      </p>
    </>
  );
}

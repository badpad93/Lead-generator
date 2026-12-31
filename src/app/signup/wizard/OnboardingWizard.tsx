"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ProviderId } from "@/lib/registration/oidcProviders";
import { EMPTY_CONTACT, type ContactFieldIssue, type RegistrationContact } from "@/lib/registration/contactRules";
import type { SignupIntent } from "@/lib/experience/returnPath";
import { rememberPendingEmail } from "@/lib/experience/signupHandoff";
import { wizardBenefits, wizardCopy } from "@/lib/experience/wizardCopy";
import { clearIssue, type AccountField, type AccountFields, type FieldIssue } from "@/lib/experience/wizardSteps";
import type { SignupRole } from "../signupHelpers";
import ContactStep from "./ContactStep";
import ProviderStep, { type SignInChoice } from "./ProviderStep";
import WizardProgress from "./WizardProgress";
import { useRefreshRecovery } from "./useRefreshRecovery";
import RestartNotice from "./RestartNotice";
import { createEmailAccount, EXPIRED, loadPending, noticeMessage, providerErrorMessage, saveContact } from "./registrationApi";

/**
 * S4-01E "Let's Get Started": contact details first, then how to sign in.
 * 1. Your Information: the seven required fields, saved on the server
 *    (an httpOnly reference, nothing in the URL or browser storage);
 * 2. Create Your Account: Google, Yahoo, Microsoft or email + password.
 * No account exists until step 2 succeeds, and step 2 cannot create one
 * without step 1 (the server refuses). The password stays in memory only.
 */

export interface WizardProps {
  intent: SignupIntent;
  rep: string | null;
  role: SignupRole;
  /** Operator storefront the signup belongs to (branding and enrollment), if any. */
  storefront: string | null;
  available: Record<ProviderId, boolean>;
  notice: string | null;
  providerError: string | null;
  /** ?step=2: back from a provider or a reload on step 2. */
  resumeStep2: boolean;
  loginHref: string;
  /** Signs out a different account first; false when that failed. */
  clearSession: () => Promise<boolean>;
}

const SIGN_OUT_FAILED = "We couldn't sign you out of the other account. Please refresh and try again.";
const EMPTY_CREDENTIALS: AccountFields = { email: "", password: "" };

export function wizardLoginHref(next: string | null): string {
  return next ? `/login?redirect=${encodeURIComponent(next)}` : "/login";
}

function checkEmailHref(next: string | null, storefront: string | null): string {
  const q = new URLSearchParams();
  if (next) q.set("next", next);
  if (storefront) q.set("storefront", storefront);
  const s = q.toString();
  return s ? `/check-email?${s}` : "/check-email";
}

/** Keep ?step=2 in the address bar (no personal data) so a reload returns to step 2. */
function markStep(step: 1 | 2) {
  const url = new URL(window.location.href);
  if (step === 2) url.searchParams.set("step", "2");
  else url.searchParams.delete("step");
  for (const k of ["error", "notice"]) url.searchParams.delete(k);
  window.history.replaceState(window.history.state, "", url.toString());
}

function AccountExists({ loginHref }: { loginHref: string }) {
  return (
    <>
      An account already exists with this email.{" "}
      <Link href={loginHref} className="font-semibold underline">
        Sign in instead
      </Link>{" "}
      and we&apos;ll take you to the same place.
    </>
  );
}

const isStarted = (c: RegistrationContact) => Object.values(c).some((v) => v.trim() !== "");

function useWizardState(props: WizardProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [moved, setMoved] = useState(false);
  const [saved, setSaved] = useState(false);
  const [contact, setContact] = useState<RegistrationContact>(EMPTY_CONTACT);
  const [contactIssues, setContactIssues] = useState<ContactFieldIssue[]>([]);
  const [credentials, setCredentials] = useState<AccountFields>(EMPTY_CREDENTIALS);
  const [credentialIssues, setCredentialIssues] = useState<FieldIssue<AccountField>[]>([]);
  const [emailOpen, setEmailOpen] = useState(false);
  const [busy, setBusy] = useState<SignInChoice | "contact" | null>(null);
  const [error, setError] = useState<React.ReactNode>(() => noticeMessage(props.notice) ?? (props.resumeStep2 ? null : providerErrorMessage(props.providerError)));
  const [loaded, setLoaded] = useState<"pending" | "none" | null>(null);

  function go(to: 1 | 2, message: React.ReactNode = null) {
    setError(message);
    setMoved(true);
    setStep(to);
    markStep(to);
  }

  return {
    step, moved, saved, setSaved, contact, setContact, contactIssues, setContactIssues, credentials, setCredentials,
    credentialIssues, setCredentialIssues, emailOpen, setEmailOpen, busy, setBusy, error, setError, loaded, setLoaded, go, setStep,
  };
}

/** Restore this browser's saved details (Back, reload, return from a provider). */
function useRestore(props: WizardProps, w: ReturnType<typeof useWizardState>) {
  const { resumeStep2, providerError, notice } = props;
  const { setContact, setSaved, setStep, setError, setLoaded } = w;
  useEffect(() => {
    let cancelled = false;
    loadPending().then((p) => {
      if (cancelled) return;
      setLoaded(p.state === "pending" ? "pending" : "none");
      if (p.state === "pending") {
        setContact(p.contact);
        setSaved(true);
        if (resumeStep2) setStep(2);
        if (resumeStep2) setError(providerErrorMessage(providerError));
      } else if (resumeStep2 && !notice) {
        setError(EXPIRED);
        markStep(1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [resumeStep2, providerError, notice, setContact, setSaved, setStep, setError, setLoaded]);
}

export default function OnboardingWizard(props: WizardProps) {
  const { intent, rep, role, storefront, available, loginHref, clearSession } = props;
  const copy = wizardCopy(intent);
  const w = useWizardState(props);
  const inFlight = useRef(false);
  const recovery = useRefreshRecovery(isStarted(w.contact) && !w.saved);
  useRestore(props, w);

  async function submitContact() {
    w.setBusy("contact");
    w.setError(null);
    const result = await saveContact(w.contact, { role, intent, rep, storefront });
    w.setBusy(null);
    if (!result.ok) {
      if (result.issues) w.setContactIssues(result.issues);
      return w.setError(result.error || null);
    }
    w.setSaved(true);
    w.go(2);
  }

  async function choose(choice: SignInChoice) {
    if (choice === "email") return w.setEmailOpen((o) => !o);
    w.setError(null);
    w.setBusy(choice);
    if (!(await clearSession())) {
      w.setBusy(null);
      return w.setError(SIGN_OUT_FAILED);
    }
    recovery.leave();
    // A full-page navigation: the server route answers with a redirect to the provider.
    window.location.assign(new URL(`/api/auth/${choice}?mode=register`, window.location.origin).toString());
  }

  async function createAccount() {
    if (inFlight.current) return;
    inFlight.current = true;
    w.setError(null);
    w.setBusy("email");
    try {
      if (!(await clearSession())) return w.setError(SIGN_OUT_FAILED);
      const email = w.credentials.email.trim().toLowerCase();
      const result = await createEmailAccount(email, w.credentials.password);
      if (result.ok) {
        rememberPendingEmail(email);
        recovery.leave();
        window.location.assign(checkEmailHref(intent.next, storefront));
        return;
      }
      if (result.code === "REGISTRATION_EXPIRED") {
        w.setSaved(false);
        return w.go(1, EXPIRED);
      }
      w.setError(result.code === "ACCOUNT_EXISTS" ? <AccountExists loginHref={loginHref} /> : result.error);
    } finally {
      inFlight.current = false;
      w.setBusy(null);
    }
  }

  return (
    <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8" data-testid="onboarding-wizard" data-topic={copy.topic} data-step={w.step}>
      <WizardProgress step={w.step} />
      {recovery.restarted && w.loaded === "none" && <RestartNotice hasDestination={!!intent.next} onDismiss={recovery.dismiss} />}
      {w.step === 1 ? (
        <ContactStep
          title="Let's Get Started"
          lead={copy.lead}
          value={w.contact}
          issues={w.contactIssues}
          busy={w.busy === "contact"}
          busyLabel="Saving…"
          submitLabel="Continue"
          arrow
          focusHeading={w.moved}
          error={w.error}
          note={<Benefits items={wizardBenefits(intent)} />}
          footer={<StepOneFooter loginHref={loginHref} />}
          onChange={(field, value) => {
            w.setContact((c) => ({ ...c, [field]: value }));
            w.setSaved(false);
            w.setContactIssues((i) => clearIssue(i, field));
          }}
          onIssues={w.setContactIssues}
          onSubmit={submitContact}
        />
      ) : (
        <ProviderStep
          contact={w.contact}
          available={available}
          busy={w.busy === "contact" ? null : w.busy}
          emailOpen={w.emailOpen}
          credentials={w.credentials}
          issues={w.credentialIssues}
          error={w.error}
          focusHeading={w.moved}
          onChoose={choose}
          onCredentials={(field, value) => {
            w.setCredentials((c) => ({ ...c, [field]: value }));
            w.setCredentialIssues((i) => clearIssue(i, field));
          }}
          onIssues={w.setCredentialIssues}
          onCreate={createAccount}
          onBack={() => w.go(1)}
        />
      )}
    </div>
  );
}

/** What an account unlocks for the page the visitor asked for (unchanged from S4-01B). */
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

function StepOneFooter({ loginHref }: { loginHref: string }) {
  return (
    <>
      <p className="mt-6 text-center text-sm text-gray-600">
        Already have an account?{" "}
        <Link href={loginHref} className="font-semibold text-green-dark hover:underline" data-testid="wizard-signin">
          Sign in
        </Link>
      </p>
      <p className="mt-4 text-center text-xs leading-relaxed text-gray-500">
        We use these details to set up your account and help with your requests. See our{" "}
        <Link href="/privacy-policy" className="underline hover:text-navy">Privacy Policy</Link>.
      </p>
    </>
  );
}

"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { storeRedirectAfterLogin, storeSignupRole } from "@/lib/auth";
import { emptyContact, type ContactIssue, type SignupContact } from "@/lib/signupContact";
import { storeIntent, type SignupIntent } from "@/lib/experience/returnPath";
import { rememberPendingEmail, storeSignupRep } from "@/lib/experience/signupHandoff";
import { wizardBenefits, wizardCopy } from "@/lib/experience/wizardCopy";
import { clearIssue, type AccountField, type AccountFields, type FieldIssue } from "@/lib/experience/wizardSteps";
import type { OAuthProvider } from "../OAuthButtons";
import type { SignupRole } from "../signupHelpers";
import AccountStep from "./AccountStep";
import ContactStep from "./ContactStep";
import WizardProgress from "./WizardProgress";
import { useRefreshRecovery } from "./useRefreshRecovery";
import RestartNotice from "./RestartNotice";

/**
 * S4-01B "Let's Get Started": one account for everything, in three steps.
 * 1. name, email, phone and password (or Google / Microsoft / Yahoo);
 * 2. the address every account needs (a provider account is asked for its
 *    phone and address after signing in, as step 1 is skipped);
 * 3. confirm the email address (the check-email screen), then straight on
 *    to where the visitor was headed.
 * Reuses the existing signup API, roles, intent preservation and OAuth.
 * The password stays in memory: never in storage, the URL or logs, and no
 * account or CRM record exists until "Create My Free Account".
 */

export interface WizardProps {
  intent: SignupIntent;
  rep: string | null;
  role: SignupRole;
  initialError: string | null;
  /** Signs out a different account first; false when that failed. */
  clearSession: () => Promise<boolean>;
  oauth: Record<OAuthProvider, (role: string) => Promise<void> | void>;
}

const SIGN_OUT_FAILED = "We couldn't sign you out of the other account. Please refresh and try again.";
const EMPTY_ACCOUNT: AccountFields = { firstName: "", lastName: "", email: "", phone: "", password: "" };

export function wizardLoginHref(next: string | null): string {
  return next ? `/login?redirect=${encodeURIComponent(next)}` : "/login";
}

function checkEmailHref(next: string | null): string {
  return next ? `/check-email?next=${encodeURIComponent(next)}` : "/check-email";
}

function signupBody(a: AccountFields, c: SignupContact, p: WizardProps) {
  return {
    first_name: a.firstName.trim(),
    last_name: a.lastName.trim(),
    email: a.email.trim().toLowerCase(),
    phone: a.phone.trim(),
    address: c.address.trim(),
    city: c.city.trim(),
    state: c.state.trim(),
    zip: c.zip.trim(),
    password: a.password,
    role: p.role,
    intent: p.intent.intent,
    next: p.intent.next,
    sales_rep_name: p.rep ?? "",
    storefront_slug: null,
  };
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

async function failureMessage(res: Response, loginHref: string): Promise<React.ReactNode> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (data.code === "ACCOUNT_EXISTS") return <AccountExists loginHref={loginHref} />;
  return data.error || "We couldn't create your account. Please try again.";
}

/** True once the visitor has typed anything worth warning about. */
function isStarted(a: AccountFields, c: SignupContact): boolean {
  return [...Object.values(a), ...Object.values(c)].some((v) => typeof v === "string" && v.trim() !== "");
}

export default function OnboardingWizard(props: WizardProps) {
  const { intent, rep, role, initialError, clearSession, oauth } = props;
  const copy = wizardCopy(intent);
  const loginHref = wizardLoginHref(intent.next);
  const [step, setStep] = useState<1 | 2>(1);
  const [moved, setMoved] = useState(false);
  const [account, setAccount] = useState<AccountFields>(EMPTY_ACCOUNT);
  const [contact, setContact] = useState<SignupContact>(emptyContact);
  const [accountIssues, setAccountIssues] = useState<FieldIssue<AccountField>[]>([]);
  const [contactIssues, setContactIssues] = useState<ContactIssue[]>([]);
  const [busy, setBusy] = useState<OAuthProvider | "email" | null>(null);
  const [error, setError] = useState<React.ReactNode>(initialError);
  const inFlight = useRef(false);
  const recovery = useRefreshRecovery(isStarted(account, contact));

  function go(to: 1 | 2) {
    setError(null);
    setMoved(true);
    setStep(to);
  }

  async function createAccount() {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setBusy("email");
    try {
      if (!(await clearSession())) {
        setError(SIGN_OUT_FAILED);
        return;
      }
      const res = await fetch("/api/auth/signup-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signupBody(account, contact, props)),
      });
      if (!res.ok) {
        setError(await failureMessage(res, loginHref));
        return;
      }
      storeSignupRole(role);
      rememberPendingEmail(account.email.trim().toLowerCase());
      recovery.leave();
      window.location.assign(checkEmailHref(intent.next));
    } catch {
      setError("We couldn't create your account. Please try again.");
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }

  async function continueWith(provider: OAuthProvider) {
    setError(null);
    setBusy(provider);
    try {
      if (!(await clearSession())) {
        setError(SIGN_OUT_FAILED);
        setBusy(null);
        return;
      }
      storeSignupRole(role);
      storeIntent(intent);
      storeSignupRep(rep);
      if (intent.next) storeRedirectAfterLogin(intent.next);
      recovery.leave();
      await oauth[provider](role);
    } catch {
      setError(`We couldn't connect to ${provider[0].toUpperCase()}${provider.slice(1)}. Please try again.`);
      setBusy(null);
    }
  }

  return (
    <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8" data-testid="onboarding-wizard" data-topic={copy.topic}>
      <WizardProgress step={step} />
      {recovery.restarted && <RestartNotice hasDestination={!!intent.next} onDismiss={recovery.dismiss} />}
      {step === 1 ? (
        <>
          {error && (
            <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {error}
            </div>
          )}
          <AccountStep
            copy={copy}
            benefits={wizardBenefits(intent)}
            value={account}
            issues={accountIssues}
            busy={busy}
            focusHeading={moved}
            loginHref={loginHref}
            onChange={(field, value) => {
              setAccount((a) => ({ ...a, [field]: value }));
              setAccountIssues((i) => clearIssue(i, field));
            }}
            onIssues={setAccountIssues}
            onContinue={() => go(2)}
            onOAuth={continueWith}
          />
        </>
      ) : (
        <ContactStep
          value={contact}
          issues={contactIssues}
          busy={busy === "email"}
          focusHeading={moved}
          submitLabel="Create My Free Account"
          busyLabel="Creating your account…"
          error={error}
          consent
          withPhone={false}
          onChange={(field, value) => {
            setContact((c) => ({ ...c, [field]: value }));
            setContactIssues((i) => clearIssue(i, field));
          }}
          onIssues={setContactIssues}
          onSubmit={createAccount}
          onBack={() => go(1)}
        />
      )}
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { contactIssues as findContactIssues, emptyContact, type ContactIssue, type SignupContact } from "@/lib/signupContact";
import { clearIssue } from "@/lib/experience/wizardSteps";
import ContactForm from "./wizard/ContactStep";
import AllSet from "./wizard/AllSet";
import WizardProgress from "./wizard/WizardProgress";

export interface ContactStep {
  email: string;
  initial: Partial<SignupContact>;
  save: (contact: SignupContact) => Promise<void>;
  /** Step 3 line and fallback link once saved (the caller navigates). */
  done?: { line: string; href: string };
}

function initialContact(initial: Partial<SignupContact>): SignupContact {
  const fields = { ...emptyContact };
  for (const key of Object.keys(fields) as Array<keyof SignupContact>) {
    fields[key] = initial[key] ?? "";
  }
  return fields;
}

/**
 * Completing a Google / Microsoft / Yahoo account (S4-01B step 2): the same
 * contact fields and rules as email signup, prefilled from what the
 * account or provider already has. Then "You're All Set!" while the caller
 * takes the person on to their destination.
 */
export default function OAuthContact({ email, initial, save, done }: ContactStep) {
  const [value, setValue] = useState<SignupContact>(() => initialContact(initial));
  const [issues, setIssues] = useState<ContactIssue[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);

  async function submit() {
    if (inFlight.current || findContactIssues(value).length) return;
    inFlight.current = true;
    setError("");
    setBusy(true);
    try {
      await save(value);
      setSaved(true);
    } catch {
      setError("We couldn't save your contact details. Please try again.");
      setBusy(false);
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <div className="mx-auto my-8 w-full max-w-md px-4 sm:my-12">
      <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8" data-testid="oauth-contact">
        {saved ? (
          <AllSet line={done?.line ?? "Let's get you started."} href={done?.href ?? "/dashboard"} />
        ) : (
          <>
            <WizardProgress step={2} />
            <ContactForm
              value={value}
              issues={issues}
              busy={busy}
              focusHeading={false}
              submitLabel="Complete My Account"
              note={<p className="-mt-3 mb-5 break-words text-sm text-gray-600">Signed in as {email}</p>}
              error={error || undefined}
              onChange={(field, next) => {
                setValue((prev) => ({ ...prev, [field]: next }));
                setIssues((i) => clearIssue(i, field));
              }}
              onIssues={setIssues}
              onSubmit={submit}
            />
          </>
        )}
      </div>
    </div>
  );
}

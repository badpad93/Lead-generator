"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { EMPTY_CONTACT, type ContactFieldIssue, type RegistrationContact } from "@/lib/registration/contactRules";
import { safeDestination } from "@/lib/experience/returnPath";
import { clearIssue } from "@/lib/experience/wizardSteps";
import { createBrowserClient } from "@/lib/supabase";
import ContactStep from "@/app/signup/wizard/ContactStep";

type Status = { required: boolean; complete: boolean; email: string; contact: RegistrationContact };
type Load = { kind: "loading" } | { kind: "error" } | { kind: "ready"; status: Status };

const LOAD_FAILED = "We couldn't load your account right now.";

/** /complete-account can never send someone back to itself or off-site. */
function destinationFrom(nextParam: string | null): string {
  const next = safeDestination(nextParam);
  return next && !next.startsWith("/complete-account") ? next : "/dashboard";
}

async function fetchStatus(): Promise<Status> {
  const res = await fetch("/api/account/contact", { cache: "no-store" });
  if (res.status === 401) {
    window.location.replace(`/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    throw new Error("signed out");
  }
  if (!res.ok) throw new Error("unavailable");
  return (await res.json()) as Status;
}

type SaveOutcome = { ok: true } | { ok: false; error: string; issues?: ContactFieldIssue[] };

async function saveContact(c: RegistrationContact): Promise<SaveOutcome> {
  try {
    const res = await fetch("/api/account/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ first_name: c.firstName, last_name: c.lastName, phone: c.phone, address: c.address, city: c.city, state: c.state, zip: c.zip }),
    });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => ({}))) as { error?: string; issues?: ContactFieldIssue[] };
    return { ok: false, error: data.issues?.length ? "" : data.error || "We couldn't save your information. Please try again.", issues: data.issues };
  } catch {
    return { ok: false, error: "We couldn't save your information. Please try again." };
  }
}

function SignOut() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signOut() {
    setBusy(true);
    setFailed(false);
    const { error } = await createBrowserClient().auth.signOut().catch(() => ({ error: true }));
    if (!error) return window.location.replace("/login");
    setBusy(false);
    setFailed(true);
  }
  return (
    <div className="mt-6 text-center">
      <button type="button" onClick={signOut} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-gray-600 hover:bg-gray-50 hover:text-navy" data-testid="complete-account-signout">
        {busy ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
        Sign out
      </button>
      {failed && <p role="alert" className="mt-2 text-sm text-red-700">We couldn&apos;t sign you out. Please try again.</p>}
    </div>
  );
}

function Retry() {
  return (
    <div role="alert" className="space-y-4 text-center" data-testid="complete-account-retry">
      <p className="text-navy">{LOAD_FAILED}</p>
      <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-xl bg-green-primary px-5 font-semibold text-navy hover:bg-green-hover">
        Try again
      </button>
    </div>
  );
}

/**
 * S4-01E: an existing account without complete contact details fills them
 * in here before using protected features (whatever the provider or the
 * account's age). Prefilled from the profile; no skip; sign-out allowed.
 * The proxy and the APIs enforce it; this page is only the way through.
 */
export default function CompleteAccountClient({ nextParam }: { nextParam: string | null }) {
  const destination = destinationFrom(nextParam);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [contact, setContact] = useState<RegistrationContact>(EMPTY_CONTACT);
  const [issues, setIssues] = useState<ContactFieldIssue[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    let cancelled = false;
    fetchStatus()
      .then((status) => {
        if (cancelled) return;
        if (status.complete) return window.location.replace(destination);
        setContact(status.contact);
        setLoad({ kind: "ready", status });
      })
      .catch(() => {
        if (!cancelled) setLoad({ kind: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [destination]);

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const result = await saveContact(contact);
    inFlight.current = false;
    if (result.ok) return window.location.replace(destination);
    setBusy(false);
    if (result.issues) setIssues(result.issues);
    setError(result.error || null);
  }

  return (
    <div className="flex min-h-[calc(100vh-160px)] items-start justify-center px-4 py-8 sm:items-center sm:py-14">
      <div className="w-full max-w-lg rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8" data-testid="complete-account">
        {load.kind === "loading" && (
          <div className="flex justify-center py-10" role="status" aria-label="Loading your account">
            <Loader2 className="h-8 w-8 motion-safe:animate-spin text-green-primary" />
          </div>
        )}
        {load.kind === "error" && <Retry />}
        {load.kind === "ready" && (
          <ContactStep
            title="Complete Your Account"
            lead="Please confirm your contact information to continue using Vending Connector."
            note={load.status.email ? <p className="-mt-3 mb-5 text-sm text-gray-600">Signed in as <strong className="break-words text-navy">{load.status.email}</strong></p> : null}
            value={contact}
            issues={issues}
            busy={busy}
            busyLabel="Saving…"
            submitLabel="Save and Continue"
            focusHeading={false}
            error={error}
            testId="complete-account-form"
            onChange={(field, value) => {
              setContact((c) => ({ ...c, [field]: value }));
              setIssues((i) => clearIssue(i, field));
            }}
            onIssues={setIssues}
            onSubmit={submit}
          />
        )}
        {load.kind !== "loading" && <SignOut />}
      </div>
    </div>
  );
}

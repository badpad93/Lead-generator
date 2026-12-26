"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { createBrowserClient } from "@/lib/supabase";
import { INTEREST_KEYS, INTERESTS, type InterestKey } from "@/lib/experience/interests";
import { preselectedInterests, readIntent, type SignupIntent } from "@/lib/experience/returnPath";

/**
 * "What brings you to Vending Connector?" Personalizes navigation, home
 * and recommendations. Choosing an option never unlocks anything: access
 * is decided on the server from verified records only.
 */

interface Experience {
  interests: InterestKey[];
  signup: SignupIntent;
  name: string;
}

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await createBrowserClient().auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

function useExperience(): Experience | null | "error" {
  const [exp, setExp] = useState<Experience | null | "error">(null);
  useEffect(() => {
    authHeader()
      .then((headers) => fetch("/api/account/experience", { headers }))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setExp)
      .catch(() => setExp("error"));
  }, []);
  return exp;
}

function Option({ k, selected, onToggle }: { k: InterestKey; selected: boolean; onToggle: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={selected}
        data-interest={k}
        className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors ${
          selected ? "border-green-primary bg-green-50 ring-1 ring-green-primary" : "border-gray-200 bg-white hover:border-navy-100 hover:bg-navy-50"
        }`}
      >
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${selected ? "border-green-dark bg-green-dark text-white" : "border-gray-300 bg-white"}`}
          aria-hidden="true"
        >
          {selected && <Check className="h-3.5 w-3.5" />}
        </span>
        <span>
          <span className="block font-semibold text-navy">{INTERESTS[k].label}</span>
          <span className="mt-0.5 block text-sm text-gray-600">{INTERESTS[k].description}</span>
        </span>
      </button>
    </li>
  );
}

function loaded(exp: Experience | null | "error"): Experience | null {
  return exp && exp !== "error" ? exp : null;
}

/** URL first (the link they followed), then what was saved at signup. */
function mergeIntent(fromUrl: SignupIntent, stored: SignupIntent | undefined): SignupIntent {
  return { intent: fromUrl.intent ?? stored?.intent ?? null, next: fromUrl.next ?? stored?.next ?? null };
}

function Header({ name }: { name: string }) {
  const firstName = name.split(" ")[0];
  return (
    <>
      <p className="text-sm font-semibold uppercase tracking-wider text-green-dark">{firstName ? `Welcome, ${firstName}` : "Welcome"}</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy">What brings you to Vending Connector?</h1>
      <p className="mt-2 text-gray-600">Choose everything that applies. We&apos;ll set up your account around it, and you can change this any time.</p>
    </>
  );
}

function initialChoice(exp: Experience | null, intent: SignupIntent): InterestKey[] {
  return exp ? preselectedInterests(intent.intent, exp.interests) : [];
}

/** Save the choices; resolves to where to go next. */
async function submitInterests(interests: InterestKey[], intent: SignupIntent): Promise<string> {
  const res = await fetch("/api/account/interests", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: JSON.stringify({ interests, intent: intent.intent, next: intent.next }),
  });
  const data = (await res.json().catch(() => ({}))) as { next?: string; error?: string };
  if (!res.ok) throw new Error(data.error || "Could not save. Please try again.");
  return data.next || "/dashboard";
}

function Options({ pending, chosen, onToggle }: { pending: boolean; chosen: InterestKey[]; onToggle: (k: InterestKey) => void }) {
  if (pending) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-green-primary" aria-label="Loading" />
      </div>
    );
  }
  return (
    <ul className="mt-8 grid gap-3 sm:grid-cols-2">
      {INTEREST_KEYS.map((k) => (
        <Option key={k} k={k} selected={chosen.includes(k)} onToggle={() => onToggle(k)} />
      ))}
    </ul>
  );
}

function Actions({ skipHref, onSave, saving, disabled }: { skipHref: string; onSave: () => void; saving: boolean; disabled: boolean }) {
  return (
    <div className="mt-8 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
      <a href={skipHref} className="text-center text-sm font-semibold text-gray-600 hover:text-navy">
        Skip for now
      </a>
      <button
        type="button"
        onClick={onSave}
        disabled={disabled}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-green-primary px-6 py-3.5 font-semibold text-navy transition-colors hover:bg-green-hover disabled:opacity-60"
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Continue
      </button>
    </div>
  );
}

export default function WelcomeClient() {
  const params = useSearchParams();
  const raw = useExperience();
  const exp = loaded(raw);
  const [selected, setSelected] = useState<InterestKey[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const intent = mergeIntent(readIntent({ intent: params.get("intent"), next: params.get("next") }), exp?.signup);
  const chosen = selected ?? initialChoice(exp, intent);
  const pending = raw === null;

  const toggle = (k: InterestKey) => setSelected(chosen.includes(k) ? chosen.filter((x) => x !== k) : [...chosen, k]);
  const save = () => {
    if (chosen.length === 0) return setError("Choose at least one option, or skip for now.");
    setSaving(true);
    setError(null);
    submitInterests(chosen, intent)
      .then((next) => window.location.assign(next))
      .catch((e: Error) => {
        setError(e.message);
        setSaving(false);
      });
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
      <Header name={exp ? exp.name : ""} />
      <Options pending={pending} chosen={chosen} onToggle={toggle} />
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
      <Actions skipHref={intent.next ?? "/dashboard"} onSave={save} saving={saving} disabled={saving || pending} />
    </div>
  );
}

"use client";

import { useState } from "react";
import { contactProblem, emptyContact, type SignupContact } from "@/lib/signupContact";
import { ContactFields } from "./SignupForm";

export interface ContactStep {
  email: string;
  initial: Partial<SignupContact>;
  save: (contact: SignupContact) => Promise<void>;
}

export default function OAuthContact({ email, initial, save }: ContactStep) {
  const [value, setValue] = useState<SignupContact>(() => {
    const fields = { ...emptyContact };
    for (const key of Object.keys(fields) as Array<keyof SignupContact>) {
      fields[key] = initial[key] ?? "";
    }
    return fields;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form className="mx-auto my-12 max-w-md space-y-4 px-4" onSubmit={async (event) => {
      event.preventDefault();
      const problem = contactProblem(value);
      if (problem) return setError(problem);
      setError("");
      setBusy(true);
      try {
        await save(value);
      } catch {
        setError("We couldn't save your contact details. Please try again.");
        setBusy(false);
      }
    }}>
      <h1 className="text-2xl font-bold text-navy">Finish creating your account</h1>
      <p className="break-words text-sm">Signed in as {email}</p>
      <ContactFields busy={busy} value={value} onChange={(key, next) => setValue((prev) => ({ ...prev, [key]: next }))} />
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-xl bg-green-primary py-3 font-semibold text-navy">
        {busy ? "Saving..." : "Save and continue"}
      </button>
    </form>
  );
}

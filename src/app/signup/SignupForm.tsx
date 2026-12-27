"use client";

import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";

import { emptyContact, type SignupContact } from "@/lib/signupContact";

export interface SignupFields extends SignupContact {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

const INPUT =
  "w-full rounded-xl border border-gray-300 px-4 py-3 text-base text-navy placeholder:text-gray-400 focus:border-green-primary focus:outline-none focus:ring-2 focus:ring-green-primary/30 disabled:bg-gray-50 sm:text-sm";

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-navy">
        {label}
      </label>
      {children}
    </div>
  );
}

const CONTACT_FIELDS = [
  ["phone", "Phone number", "tel"],
  ["address", "Street address", "address-line1"],
  ["city", "City", "address-level2"],
  ["state", "State", "address-level1"],
  ["zip", "ZIP code", "postal-code"],
] as const;

export function ContactFields({ value, busy, onChange }: {
  value: SignupContact;
  busy: boolean;
  onChange: (key: keyof SignupContact, value: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {CONTACT_FIELDS.map(([key, label, autoComplete]) => (
        <div key={key} className={key === "state" || key === "zip" ? "" : "col-span-2"}>
          <Field id={key} label={label}>
            <input id={key} type={key === "phone" ? "tel" : "text"} autoComplete={autoComplete}
              className={INPUT} required disabled={busy} value={value[key]}
              onChange={(event) => onChange(key, event.target.value)} />
          </Field>
        </div>
      ))}
    </div>
  );
}

export default function SignupForm({
  busy,
  submitStyle,
  onSubmit,
}: {
  busy: boolean;
  submitStyle?: React.CSSProperties;
  onSubmit: (f: SignupFields) => void;
}) {
  const [f, setF] = useState<SignupFields>({ ...emptyContact, firstName: "", lastName: "", email: "", password: "" });
  const [show, setShow] = useState(false);
  const set = (k: keyof SignupFields) => (e: React.ChangeEvent<HTMLInputElement>) => setF((prev) => ({ ...prev, [k]: e.target.value }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(f);
      }}
      className="space-y-4"
      noValidate
    >
      <div className="grid grid-cols-2 gap-3">
        <Field id="first-name" label="First name">
          <input id="first-name" value={f.firstName} onChange={set("firstName")} disabled={busy} className={INPUT} autoComplete="given-name" required />
        </Field>
        <Field id="last-name" label="Last name">
          <input id="last-name" value={f.lastName} onChange={set("lastName")} disabled={busy} className={INPUT} autoComplete="family-name" required />
        </Field>
      </div>
      <Field id="email" label="Email">
        <input id="email" type="email" value={f.email} onChange={set("email")} disabled={busy} placeholder="you@example.com" className={INPUT} autoComplete="email" inputMode="email" required />
      </Field>
      <ContactFields busy={busy} value={f} onChange={(key, value) => setF((prev) => ({ ...prev, [key]: value }))} />
      <Field id="password" label="Password">
        <div className="relative">
          <input
            id="password"
            type={show ? "text" : "password"}
            value={f.password}
            onChange={set("password")}
            disabled={busy}
            placeholder="At least 8 characters"
            className={`${INPUT} pr-12`}
            autoComplete="new-password"
            minLength={8}
            required
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-gray-500 hover:text-navy"
            aria-label={show ? "Hide password" : "Show password"}
          >
            {show ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </Field>
      <button
        type="submit"
        disabled={busy}
        style={submitStyle}
        className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${submitStyle ? "" : "bg-green-primary text-navy hover:bg-green-hover"}`}
      >
        {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
        {busy ? "Creating your account..." : "Create Your Free Account"}
      </button>
    </form>
  );
}

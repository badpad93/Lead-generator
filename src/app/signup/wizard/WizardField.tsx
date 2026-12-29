"use client";

import { forwardRef, useId, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

export const WIZARD_INPUT =
  "w-full rounded-xl border px-4 py-3 text-base text-navy placeholder:text-gray-400 focus:outline-none focus:ring-2 disabled:bg-gray-50 sm:text-sm";

function inputClass(error: string | null): string {
  return `${WIZARD_INPUT} ${error ? "border-red-400 focus:border-red-500 focus:ring-red-200" : "border-gray-300 focus:border-green-primary focus:ring-green-primary/30"}`;
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  id: string;
  label: string;
  error: string | null;
  hint?: string;
};

/** A labelled input whose message is announced and tied to it (aria-describedby). */
const WizardField = forwardRef<HTMLInputElement, Props>(function WizardField({ id, label, error, hint, className, ...input }, ref) {
  const msgId = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-navy">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? msgId : undefined}
        className={inputClass(error)}
        {...input}
      />
      <FieldMessage id={msgId} error={error} hint={hint} />
    </div>
  );
});

export default WizardField;

function FieldMessage({ id, error, hint }: { id: string; error: string | null; hint?: string }) {
  if (error) {
    return (
      <p id={id} className="mt-1 text-sm text-red-700">
        {error}
      </p>
    );
  }
  return hint ? (
    <p id={id} className="mt-1 text-xs text-gray-500">
      {hint}
    </p>
  ) : null;
}

/** Password input with a show/hide toggle. The value lives in memory only. */
export const PasswordField = forwardRef<HTMLInputElement, Omit<Props, "type">>(function PasswordField({ id, label, error, hint, className, ...input }, ref) {
  const msgId = useId();
  const [show, setShow] = useState(false);
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-navy">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          type={show ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? msgId : undefined}
          className={`${inputClass(error)} pr-12`}
          {...input}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-gray-500 hover:text-navy focus-visible:outline-2 focus-visible:outline-green-primary"
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
      <FieldMessage id={msgId} error={error} hint={hint} />
    </div>
  );
});

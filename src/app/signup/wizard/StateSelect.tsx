"use client";

import { useId } from "react";
import { US_STATE_NAMES, US_STATES } from "@/lib/types";
import { WIZARD_INPUT } from "./WizardField";

interface Props {
  id: string;
  value: string;
  error: string | null;
  disabled: boolean;
  className?: string;
  onChange: (value: string) => void;
}

const OPTIONS = [...US_STATES].sort((a, b) => US_STATE_NAMES[a].localeCompare(US_STATE_NAMES[b]));

/** Native state picker (accessible, works with address autofill). Value is the two-letter code. */
export default function StateSelect({ id, value, error, disabled, className, onChange }: Props) {
  const msgId = useId();
  const border = error ? "border-red-400 focus:border-red-500 focus:ring-red-200" : "border-gray-300 focus:border-green-primary focus:ring-green-primary/30";
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-navy">
        State
      </label>
      <select
        id={id}
        name={id}
        autoComplete="address-level1"
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? msgId : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`${WIZARD_INPUT} ${border} bg-white pr-8`}
      >
        <option value="">Select…</option>
        {OPTIONS.map((code) => (
          <option key={code} value={code}>
            {US_STATE_NAMES[code]}
          </option>
        ))}
      </select>
      {error && (
        <p id={msgId} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

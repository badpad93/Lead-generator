"use client";

import { useId } from "react";
import { accountAddressLine, type AccountProfile } from "@/lib/accountPrefill";

/**
 * "Same as my account address": an explicit choice to reuse the address on
 * the account for a business or installation address. Never preselected,
 * and hidden when the account has no complete address.
 */
export default function AccountAddressToggle({ profile, checked, onChange, label = "Same as my account address" }: {
  profile: AccountProfile | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
}) {
  const id = useId();
  const line = accountAddressLine(profile);
  if (!line) return null;
  return (
    <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5" data-testid="account-address-toggle">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-green-600" />
      <label htmlFor={id} className="text-sm text-black-primary">
        <span className="font-medium">{label}</span>
        <span className="block break-words text-black-primary/60">{line}</span>
      </label>
    </div>
  );
}

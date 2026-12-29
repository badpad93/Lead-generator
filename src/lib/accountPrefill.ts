/**
 * S4-01B: reuse what an account already holds to prefill a form. Only
 * blank fields are filled (what the person typed always wins), nothing is
 * written back to the profile, and an address is only reused when the
 * person asks for it. Pure module, safe for client components.
 */

export interface AccountProfile {
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  company_name?: string | null;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Copy `values` into the blank string fields of `form`; filled fields are kept. */
export function fillBlanks<T extends object>(form: T, values: Partial<Record<keyof T, string | null | undefined>>): T {
  const out: Record<string, unknown> = { ...(form as Record<string, unknown>) };
  for (const [key, value] of Object.entries(values)) {
    const v = text(value);
    if (v && typeof out[key] === "string" && !text(out[key])) out[key] = v;
  }
  return out as T;
}

export function hasAccountAddress(p: AccountProfile | null | undefined): boolean {
  return !!p && !!text(p.address) && !!text(p.city) && !!text(p.state) && !!text(p.zip);
}

/** "1 Main St, Austin, TX 78701" from the account, or "" when incomplete. */
export function accountAddressLine(p: AccountProfile | null | undefined): string {
  if (!p || !hasAccountAddress(p)) return "";
  return `${text(p.address)}, ${text(p.city)}, ${text(p.state)} ${text(p.zip)}`;
}

/** The account's address split into form fields, or null when incomplete. */
export function accountAddressFields(p: AccountProfile | null | undefined): { address: string; city: string; state: string; zip: string } | null {
  if (!p || !hasAccountAddress(p)) return null;
  return { address: text(p.address), city: text(p.city), state: text(p.state).toUpperCase(), zip: text(p.zip) };
}

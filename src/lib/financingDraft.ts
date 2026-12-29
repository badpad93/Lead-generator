/**
 * ONB-06: financing continuity. When the financing API asks the applicant
 * to sign in (since S4-01B: their session ended before they submitted),
 * they sign in and come straight back with their answers restored,
 * instead of starting over.
 *
 * The draft lives in sessionStorage (this tab only, gone when it closes),
 * is restored only to a signed-in applicant, and is cleared once used.
 * Date of birth is deliberately never stored.
 */
export const FINANCING_DRAFT_KEY = "vc_financing_draft";
const MAX_AGE_MS = 2 * 60 * 60 * 1000;

export const DRAFT_FIELDS = [
  "fullName", "email", "phone", "citizenship", "creditRange", "netWorthRange", "annualIncome",
  "verifiableIncome", "taxLiens", "bankruptcy", "judgments", "felony", "legalActions", "federalDebt",
] as const;
export type DraftField = (typeof DRAFT_FIELDS)[number];
export type FinancingDraft = Partial<Record<DraftField, string>>;

interface StoredDraft { v: 1; at: number; fields: FinancingDraft }

function pick(values: Record<string, unknown>): FinancingDraft {
  const out: FinancingDraft = {};
  for (const k of DRAFT_FIELDS) {
    const v = values[k];
    if (typeof v === "string" && v.length <= 200) out[k] = v;
  }
  return out;
}

export function encodeDraft(values: Record<string, unknown>, now = Date.now()): string {
  const stored: StoredDraft = { v: 1, at: now, fields: pick(values) };
  return JSON.stringify(stored);
}

function fresh(s: StoredDraft | null, now: number): s is StoredDraft {
  return s?.v === 1 && typeof s.at === "number" && now - s.at <= MAX_AGE_MS;
}

export function decodeDraft(raw: string | null, now = Date.now()): FinancingDraft | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as StoredDraft | null;
    return fresh(s, now) ? pick(s.fields ?? {}) : null;
  } catch {
    return null;
  }
}

/** Where to send the applicant to sign in and come back to this form. */
export function resumeSignInHref(search: string): string {
  const params = new URLSearchParams(search);
  params.set("resume", "1");
  return `/login?redirect=${encodeURIComponent(`/financing?${params.toString()}`)}`;
}

export function saveDraft(values: Record<string, unknown>): void {
  try { window.sessionStorage.setItem(FINANCING_DRAFT_KEY, encodeDraft(values)); } catch { /* storage unavailable */ }
}

/** Read and remove the draft (one use). */
export function takeDraft(): FinancingDraft | null {
  try {
    const d = decodeDraft(window.sessionStorage.getItem(FINANCING_DRAFT_KEY));
    window.sessionStorage.removeItem(FINANCING_DRAFT_KEY);
    return d;
  } catch {
    return null;
  }
}

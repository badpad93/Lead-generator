/**
 * S4-01B: small hand-offs between signup screens that must not travel in
 * the URL. The address waiting for verification stays in this tab only
 * (sessionStorage) so the check-email screen can show it and offer a resend
 * without putting it in a link; a sales rep credit rides the OAuth round
 * trip like the signup intent does. Never a password or token. Client only;
 * storage failures are ignored (the flow still works, with less context).
 */
const PENDING_EMAIL_KEY = "vc_pending_verification";
const REP_KEY = "vc_signup_rep";

export function rememberPendingEmail(email: string): void {
  try {
    sessionStorage.setItem(PENDING_EMAIL_KEY, email);
  } catch {
    // storage unavailable
  }
}

export function pendingEmail(): string {
  try {
    return sessionStorage.getItem(PENDING_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function cleanRep(rep: unknown): string | null {
  const r = typeof rep === "string" ? rep.trim().slice(0, 100) : "";
  return r || null;
}

export function storeSignupRep(rep: string | null): void {
  try {
    const r = cleanRep(rep);
    if (r) localStorage.setItem(REP_KEY, r);
    else localStorage.removeItem(REP_KEY);
  } catch {
    // storage unavailable
  }
}

export function consumeSignupRep(): string | null {
  try {
    const r = localStorage.getItem(REP_KEY);
    localStorage.removeItem(REP_KEY);
    return cleanRep(r);
  } catch {
    return null;
  }
}

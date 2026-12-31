import crypto from "node:crypto";

/**
 * S4-01E: keys derived from the server-only service role secret, one per
 * purpose, so signed cookies and network hashes need no new secret. Never
 * import into client components.
 */
function rootSecret(): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return secret;
}

export function derivedKey(purpose: string): Buffer {
  return crypto.createHmac("sha256", rootSecret()).update(`vending-connector:${purpose}:v1`).digest();
}

/** `${payload}.${signature}` with an HMAC bound to the purpose. */
export function signValue(purpose: string, payload: string): string {
  const sig = crypto.createHmac("sha256", derivedKey(purpose)).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

/** The payload when the signature matches, else null (constant-time compare). */
export function verifySignedValue(purpose: string, signed: string | null | undefined): string | null {
  if (!signed) return null;
  const dot = signed.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = signed.slice(0, dot);
  const expected = Buffer.from(signValue(purpose, payload).slice(dot + 1));
  const given = Buffer.from(signed.slice(dot + 1));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given) ? payload : null;
}

/** Keyed hash of a network address for abuse limits (never stored raw, never used to authorize). */
export function networkHash(address: string | null | undefined): string | null {
  const value = (address ?? "").trim();
  return value ? crypto.createHmac("sha256", derivedKey("network")).update(value).digest("hex") : null;
}

/** First address in the forwarded chain, if any. */
export function forwardedAddress(headers: Headers): string | null {
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || headers.get("x-real-ip")?.trim() || null;
}

import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/safeCompare";

/**
 * Calendly webhook signature (developer.calendly.com/docs/webhooks/overview).
 *
 * Header `Calendly-Webhook-Signature: t=<unix seconds>,v1=<hex hmac>`, where
 * the HMAC-SHA256 covers `<t>.<raw body>`. The raw request text must be used:
 * re-serialized JSON does not verify.
 */
export const CALENDLY_SIGNATURE_HEADER = "calendly-webhook-signature";
/** Deliveries signed further than this from now, past or future, are refused. */
export const SIGNATURE_TOLERANCE_SECONDS = 180;

export type SignatureCheck = { ok: true } | { ok: false; code: "missing" | "malformed" | "stale" | "mismatch" };

const HEADER_RE = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/;

export function signCalendlyBody(rawBody: string, signingKey: string, timestamp: number | string): string {
  return createHmac("sha256", signingKey).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
}

export function verifyCalendlySignature(
  rawBody: string,
  header: string | null,
  signingKey: string,
  nowMs: number = Date.now(),
): SignatureCheck {
  if (!header) return { ok: false, code: "missing" };
  const parts = HEADER_RE.exec(header.trim());
  if (!parts || !signingKey) return { ok: false, code: "malformed" };
  const [, timestamp, signature] = parts;
  if (!safeEqual(signCalendlyBody(rawBody, signingKey, timestamp), signature)) return { ok: false, code: "mismatch" };
  const age = Math.abs(nowMs / 1000 - Number(timestamp));
  return age > SIGNATURE_TOLERANCE_SECONDS ? { ok: false, code: "stale" } : { ok: true };
}

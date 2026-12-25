import { Resend } from "resend";
import { reportError } from "./index";

/**
 * Phase 0A — OPS-01: a Resend client whose `emails.send` raises an ops
 * alert when an email is rejected (Resend returns `{ error }` instead of
 * throwing) or the call throws. Behaviour for callers is unchanged: the
 * same result is returned and the same exception re-thrown.
 *
 * Privacy: the alert carries the error name/status and the calling module,
 * never recipients, subjects or bodies. Email addresses in provider error
 * messages are redacted.
 */

const EMAIL_RE = /[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g;

export function redactEmails(text: string): string {
  return text.replace(EMAIL_RE, "[redacted-email]");
}

function callerModule(): string | undefined {
  const frames = (new Error().stack || "").split("\n").slice(1);
  const frame = frames.find((l) => !l.includes("monitoring/resend") && !l.includes("node:internal") && /\(|at /.test(l));
  const m = frame?.match(/((?:src|app|server)\/[^\s:)]+)/);
  return m ? m[1] : undefined;
}

function toError(raw: unknown): Error {
  const e = raw as { name?: string; message?: string; statusCode?: number } | null;
  const err = new Error(redactEmails(String(e?.message ?? raw ?? "unknown email error")).slice(0, 300));
  err.name = e?.name ? String(e.name) : "EmailSendError";
  return err;
}

function alert(kind: "rejected" | "threw", raw: unknown, caller: string | undefined): void {
  const statusCode = (raw as { statusCode?: number } | null)?.statusCode;
  void reportError({
    source: "email",
    message: kind === "rejected" ? "Email rejected by provider" : "Email send failed",
    error: toError(raw),
    context: { caller: caller ?? null, statusCode: typeof statusCode === "number" ? statusCode : null },
  });
}

export function createResend(apiKey?: string): Resend {
  const client = new Resend(apiKey);
  const send = client.emails.send.bind(client.emails);
  const monitored = async (...args: Parameters<typeof send>): ReturnType<typeof send> => {
    const caller = callerModule();
    try {
      const result = await send(...args);
      if (result && (result as { error?: unknown }).error) alert("rejected", (result as { error: unknown }).error, caller);
      return result;
    } catch (e) {
      alert("threw", e, caller);
      throw e;
    }
  };
  client.emails.send = monitored as typeof client.emails.send;
  return client;
}

import type { Resend } from "resend";
import { getResendClient } from "@/lib/resendClient";
import { outreachBlockers, recipientAllowedHere, type OutreachConfig } from "./config";
import type { OutreachAttachment } from "./assets";
import type { RenderedEmail } from "./templates";

/**
 * Apex founder outreach: one message to one recipient through the platform's
 * monitored Resend client, with an honest result.
 *
 * "accepted" means Resend took the message and returned its id; it is not
 * proof of delivery. A network failure or timeout is "uncertain": the
 * message may have been accepted, so it is retried only with the same
 * idempotency key while Resend still remembers it, and otherwise reconciled
 * or flagged, never resent blindly. Nothing here logs addresses or content.
 */

export type SendOutcome =
  | { kind: "accepted"; messageId: string }
  /** Temporary provider trouble: retry later with the same key and payload. */
  | { kind: "retry"; code: string; statusCode: number | null }
  /** Will not succeed as is: dead-letter for staff review. */
  | { kind: "failed"; code: string; statusCode: number | null }
  /** Outcome unknown; see the module note. */
  | { kind: "uncertain"; code: string }
  /** Refused before contacting the provider. */
  | { kind: "blocked"; code: string };

export interface OutreachMessage {
  to: string;
  email: RenderedEmail;
  attachments: OutreachAttachment[];
  /** Stable per customer, stage and template version; identical on every retry. */
  idempotencyKey: string;
  unsubscribeUrl: string;
}

const RETRYABLE = new Set([
  "rate_limit_exceeded",
  "internal_server_error",
  "service_unavailable",
  "concurrent_idempotent_requests",
  "daily_quota_exceeded",
  "monthly_quota_exceeded",
  "resource_locked",
]);

const SINGLE_ADDRESS = /^[^\s@,;<>]+@[^\s@,;<>]+\.[A-Za-z]{2,}$/;
const KEY_FORMAT = /^[A-Za-z0-9:_.-]{16,256}$/;

function isRetryable(code: string, status: number): boolean {
  return RETRYABLE.has(code) || status === 429 || status >= 500;
}

export function classifyProviderError(error: { name?: string; statusCode?: number | null } | null | undefined): SendOutcome {
  const code = String(error?.name ?? "unknown_error").slice(0, 64);
  const status = typeof error?.statusCode === "number" ? error.statusCode : null;
  if (status === null) return { kind: "uncertain", code };
  return { kind: isRetryable(code, status) ? "retry" : "failed", code, statusCode: status };
}

/** The first reason this message must not go out, checked before the provider is contacted. */
export function preflight(msg: OutreachMessage, cfg: OutreachConfig): string | null {
  const checks: [boolean, string][] = [
    [!SINGLE_ADDRESS.test(msg.to), "invalid_recipient"],
    [!recipientAllowedHere(cfg, msg.to), "recipient_not_allowed_outside_production"],
    [!KEY_FORMAT.test(msg.idempotencyKey), "invalid_idempotency_key"],
    [cfg.production && !msg.unsubscribeUrl.startsWith("https://"), "invalid_unsubscribe_url"],
  ];
  return outreachBlockers(cfg)[0] ?? checks.find(([bad]) => bad)?.[1] ?? null;
}

function tagValue(s: string): string {
  return s.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 256);
}

export async function sendOutreachMessage(msg: OutreachMessage, cfg: OutreachConfig, client?: Resend): Promise<SendOutcome> {
  const refused = preflight(msg, cfg);
  if (refused) return { kind: "blocked", code: refused };
  let resend: Resend;
  try {
    resend = client ?? getResendClient();
  } catch {
    return { kind: "blocked", code: "provider_not_configured" };
  }
  return deliver(resend, msg, cfg);
}

async function deliver(resend: Resend, msg: OutreachMessage, cfg: OutreachConfig): Promise<SendOutcome> {
  try {
    const { data, error } = await resend.emails.send(
      {
        from: cfg.from as string,
        to: [msg.to],
        replyTo: cfg.replyTo,
        subject: msg.email.subject,
        html: msg.email.html,
        text: msg.email.text,
        attachments: msg.attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType, ...(a.contentId ? { contentId: a.contentId } : {}) })),
        headers: {
          "List-Unsubscribe": `<${msg.unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        tags: [
          { name: "campaign", value: "apex_outreach" },
          { name: "template", value: tagValue(msg.email.templateVersion) },
        ],
      },
      { idempotencyKey: msg.idempotencyKey },
    );
    if (error) return classifyProviderError(error);
    if (data?.id) return { kind: "accepted", messageId: data.id };
    return { kind: "uncertain", code: "no_message_id" };
  } catch (e) {
    // A throw (for example an aborted or timed-out request) leaves the outcome unknown.
    return { kind: "uncertain", code: e instanceof Error && e.name ? e.name.slice(0, 64) : "send_threw" };
  }
}

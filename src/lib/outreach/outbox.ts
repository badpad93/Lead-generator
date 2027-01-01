import type { SupabaseClient } from "@supabase/supabase-js";
import { templateVersionId, type TemplateKey } from "./templates";

/**
 * The outbox rows and the database functions that move them (migration
 * 20270101200000_outreach_outbox.sql). Rows only change state through
 * claim, begin and finish; this module never sends anything itself.
 */
export type OutboxDb = Pick<SupabaseClient, "from" | "rpc">;

export interface OutboxRow {
  id: string;
  idempotency_key: string;
  template: TemplateKey;
  template_version: string;
  recipient_email: string;
  render_input: { first_name?: string | null };
  unsubscribe_token: string;
  user_id: string | null;
  lead_id: string | null;
  booking_id: string | null;
  source: "automatic" | "staff";
  attempts: number;
  lease_token: string;
}

export type FinishOutcome = "accepted" | "failed" | "retry" | "uncertain" | "held" | "cancelled" | "suppressed";

/** How long each email stays worth sending; the confirmation is bounded by its meeting instead. */
const SEND_WINDOW_HOURS: Record<TemplateKey, number | null> = { welcome: 72, meeting_confirmed: null, post_intro: 168 };
const LEASE_SECONDS = 300;

export type KeyScope = "user" | "lead" | "invitee";

/** One key per customer, stage and copy version; the same on every retry. */
export function outreachKey(template: TemplateKey, scope: KeyScope, id: string): string {
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(id)) throw new Error("outreach: unsafe key id");
  return `${templateVersionId(template).replace(/\./g, ":")}:${scope}:${id}`;
}

export interface EnqueueInput {
  template: TemplateKey;
  idempotencyKey: string;
  recipientEmail: string;
  firstName?: string | null;
  source: "automatic" | "staff";
  userId?: string | null;
  leadId?: string | null;
  bookingId?: string | null;
  createdBy?: string | null;
  sendBefore?: Date | null;
}

export type EnqueueResult = { queued: true; id: string } | { queued: false; reason: "duplicate" | "error"; code?: string };

function sendBefore(input: EnqueueInput, now: Date): string | null {
  if (input.sendBefore) return input.sendBefore.toISOString();
  const hours = SEND_WINDOW_HOURS[input.template];
  return hours === null ? null : new Date(now.getTime() + hours * 3_600_000).toISOString();
}

const orNull = <T>(value: T | null | undefined): T | null => value ?? null;

function storedName(raw: string | null | undefined): string | null {
  return raw?.trim().slice(0, 60) || null;
}

function toRow(input: EnqueueInput, now: Date) {
  return {
    idempotency_key: input.idempotencyKey,
    template: input.template,
    template_version: templateVersionId(input.template),
    recipient_email: input.recipientEmail.trim().toLowerCase(),
    render_input: { first_name: storedName(input.firstName) },
    source: input.source,
    user_id: orNull(input.userId),
    lead_id: orNull(input.leadId),
    booking_id: orNull(input.bookingId),
    created_by: orNull(input.createdBy),
    send_before: sendBefore(input, now),
  };
}

/**
 * Queues one email. A second request for the same key, or a second welcome or
 * next-steps email to the same address, is reported as a duplicate and
 * queues nothing.
 */
export async function enqueueOutreach(db: OutboxDb, input: EnqueueInput, now: Date = new Date()): Promise<EnqueueResult> {
  const { data, error } = await db.from("outreach_messages").insert(toRow(input, now)).select("id").single();
  if (error) return { queued: false, reason: error.code === "23505" ? "duplicate" : "error", code: error.code };
  return { queued: true, id: (data as { id: string }).id };
}

export async function claimBatch(db: OutboxDb, limit: number): Promise<OutboxRow[]> {
  const { data, error } = await db.rpc("claim_outreach_messages", { p_limit: limit, p_lease_seconds: LEASE_SECONDS });
  if (error) throw new Error(`outreach: claim failed (${error.code ?? "unknown"})`);
  return (data ?? []) as OutboxRow[];
}

/** True only when this worker may contact the provider now. */
export async function beginAttempt(db: OutboxDb, row: OutboxRow): Promise<boolean> {
  const { data, error } = await db.rpc("begin_outreach_attempt", { p_id: row.id, p_lease_token: row.lease_token });
  return !error && data === true;
}

export interface FinishDetail {
  messageId?: string;
  code?: string;
  holdSeconds?: number;
}

/** The row's new status, or null when this worker no longer holds it. */
export async function finishMessage(db: OutboxDb, row: OutboxRow, outcome: FinishOutcome, detail: FinishDetail = {}): Promise<string | null> {
  const { data, error } = await db.rpc("finish_outreach_message", {
    p_id: row.id,
    p_lease_token: row.lease_token,
    p_outcome: outcome,
    p_message_id: detail.messageId ?? null,
    p_code: detail.code ?? null,
    p_hold_seconds: detail.holdSeconds ?? null,
  });
  if (error) throw new Error(`outreach: finish failed (${error.code ?? "unknown"})`);
  return (data as string | null) ?? null;
}

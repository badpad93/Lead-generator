import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isStorefrontFlagEnabled } from "@/lib/storefront/flags";
import { loadTemplateAssets } from "./assetStore";
import type { AssetCheck } from "./assets";
import { outreachBlockers, readOutreachConfig, type OutreachConfig } from "./config";
import { beginAttempt, claimBatch, finishMessage, type FinishDetail, type FinishOutcome, type OutboxDb, type OutboxRow } from "./outbox";
import { preflight, sendOutreachMessage, type OutreachMessage, type SendOutcome } from "./provider";
import { recheckMessage, type Recheck } from "./recheck";
import { renderOutreachEmail, type RenderedEmail, type TemplateKey } from "./templates";

/**
 * Sends the emails the outbox hands out, one at a time. Order per email:
 * settings → last-look recheck → render → approved files → pre-send checks →
 * begin (the database's final yes) → one provider request → record the
 * answer. Anything that fails before begin is recorded without contacting
 * the provider. Logs and results carry status codes only, never addresses.
 */
export interface WorkerDeps {
  db: OutboxDb;
  config: OutreachConfig;
  flagEnabled: () => Promise<boolean>;
  recheck: (row: OutboxRow, db: OutboxDb) => Promise<Recheck>;
  loadAssets: (template: TemplateKey) => Promise<AssetCheck>;
  send: (msg: OutreachMessage, cfg: OutreachConfig) => Promise<SendOutcome>;
}

export function defaultWorkerDeps(): WorkerDeps {
  return {
    db: supabaseAdmin,
    config: readOutreachConfig(),
    flagEnabled: () => isStorefrontFlagEnabled("outreach.apex_enabled"),
    recheck: (row, db) => recheckMessage(row, db),
    loadAssets: (template) => loadTemplateAssets(template),
    send: (msg, cfg) => sendOutreachMessage(msg, cfg),
  };
}

/** The row's new outbox status, or what stopped this worker from recording one. */
export type ProcessResult = string;

type Prepared = { ok: true; msg: OutreachMessage } | { ok: false; outcome: FinishOutcome; detail: FinishDetail };

const held = (code: string, holdSeconds: number): Prepared => ({ ok: false, outcome: "held", detail: { code, holdSeconds } });

function unsubscribeUrl(cfg: OutreachConfig, row: OutboxRow): string {
  return `${cfg.appUrl}/unsubscribe/${row.unsubscribe_token}`;
}

function render(row: OutboxRow, cfg: OutreachConfig, check: Extract<Recheck, { kind: "ok" }>): RenderedEmail | null {
  try {
    return renderOutreachEmail(row.template, {
      firstName: check.firstName,
      meeting: check.meeting,
      postalAddress: cfg.postalAddress ?? "",
      unsubscribeUrl: unsubscribeUrl(cfg, row),
    });
  } catch {
    return null;
  }
}

async function build(row: OutboxRow, deps: WorkerDeps, email: RenderedEmail): Promise<Prepared> {
  const assets = await deps.loadAssets(row.template);
  if (!assets.ok) return held(`assets_${assets.problems[0]?.code ?? "unavailable"}`, 3600);
  const msg: OutreachMessage = {
    to: row.recipient_email,
    email,
    attachments: assets.attachments,
    idempotencyKey: row.idempotency_key,
    unsubscribeUrl: unsubscribeUrl(deps.config, row),
  };
  const refused = preflight(msg, deps.config);
  return refused ? { ok: false, outcome: "failed", detail: { code: refused } } : { ok: true, msg };
}

async function prepare(row: OutboxRow, deps: WorkerDeps): Promise<Prepared> {
  const blocker = outreachBlockers(deps.config)[0];
  if (blocker) return held(blocker, 3600);
  const check = await deps.recheck(row, deps.db);
  if (check.kind === "cancel") return { ok: false, outcome: "cancelled", detail: { code: check.code } };
  if (check.kind === "hold") return held(check.code, check.seconds);
  const email = render(row, deps.config, check);
  return email ? build(row, deps, email) : { ok: false, outcome: "failed", detail: { code: "render_failed" } };
}

/** What to record for the provider's answer. */
function finishFor(outcome: SendOutcome): [FinishOutcome, FinishDetail] {
  if (outcome.kind === "accepted") return ["accepted", { messageId: outcome.messageId }];
  // Refused by the provider client itself: no request went out. Recorded as a
  // retry so a lasting problem ends in the dead-letter state, not a resend loop.
  if (outcome.kind === "blocked") return ["retry", { code: outcome.code }];
  return [outcome.kind, { code: outcome.code }];
}

async function settle(deps: WorkerDeps, row: OutboxRow, [outcome, detail]: [FinishOutcome, FinishDetail]): Promise<ProcessResult> {
  return (await finishMessage(deps.db, row, outcome, detail)) ?? "lease_lost";
}

export async function processClaimed(row: OutboxRow, deps: WorkerDeps): Promise<ProcessResult> {
  const prepared = await prepare(row, deps);
  if (!prepared.ok) return settle(deps, row, [prepared.outcome, prepared.detail]);
  if (!(await beginAttempt(deps.db, row))) return "not_started";
  return settle(deps, row, finishFor(await deps.send(prepared.msg, deps.config)));
}

export interface BatchSummary {
  skipped?: string;
  claimed: number;
  results: Record<string, number>;
}

/**
 * One worker pass. Claims nothing while the flag is off or the settings are
 * incomplete. An unexpected error on one email leaves it leased; the
 * database hands it out again after the lease, with the same key.
 */
export async function runOutreachBatch(deps: WorkerDeps = defaultWorkerDeps(), limit = 10): Promise<BatchSummary> {
  if (!(await deps.flagEnabled())) return { skipped: "flag_off", claimed: 0, results: {} };
  const blocker = outreachBlockers(deps.config)[0];
  if (blocker) return { skipped: blocker, claimed: 0, results: {} };
  const rows = await claimBatch(deps.db, limit);
  const results: Record<string, number> = {};
  for (const row of rows) {
    const result = await processClaimed(row, deps).catch(() => "error");
    results[result] = (results[result] ?? 0) + 1;
  }
  return { claimed: rows.length, results };
}

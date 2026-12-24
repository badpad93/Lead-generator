/**
 * Phase 0A — OPS-01: provider-neutral error monitoring and ops alerts.
 *
 * Every report is written as ONE structured JSON line tagged
 * `[ops-alert]` to stderr, which Vercel's runtime logs (and any log
 * drain the owner attaches) capture and can alert on. When the owner
 * sets OPS_ALERT_WEBHOOK_URL (e.g. a Slack/Teams incoming webhook or an
 * error-tracking ingest URL), the same event is also POSTed there.
 *
 * Privacy: events carry the source, a message, the error name/stack and
 * small non-sensitive context (route path, status). Never pass request
 * bodies, tokens, emails or customer data in `context`.
 */

export type OpsSeverity = "error" | "warning";

export interface OpsEvent {
  source: string; // e.g. "cron:reminders", "webhook:paypal", "request"
  message: string;
  severity?: OpsSeverity;
  error?: unknown;
  context?: Record<string, string | number | boolean | null | undefined>;
}

const DEDUPE_WINDOW_MS = 5 * 60 * 1000;
const recent = new Map<string, number>();

function errorFields(error: unknown): { name?: string; detail?: string; stack?: string } {
  if (error instanceof Error) {
    return { name: error.name, detail: error.message, stack: error.stack?.split("\n").slice(0, 8).join("\n") };
  }
  if (error === undefined) return {};
  return { detail: String(error).slice(0, 500) };
}

/** Exposed for tests. */
export function __resetOpsDedupe(): void {
  recent.clear();
}

function shouldForward(key: string, now: number): boolean {
  const last = recent.get(key);
  if (last !== undefined && now - last < DEDUPE_WINDOW_MS) return false;
  recent.set(key, now);
  return true;
}

export function buildOpsPayload(event: OpsEvent, now = new Date()): Record<string, unknown> {
  return {
    tag: "ops-alert",
    at: now.toISOString(),
    severity: event.severity ?? "error",
    source: event.source,
    message: event.message,
    env: process.env.VERCEL_ENV || process.env.NODE_ENV || "unknown",
    ...errorFields(event.error),
    context: event.context ?? {},
  };
}

/**
 * Report an operational error. Never throws and never blocks the caller
 * for long (webhook forwarding is capped at 3 s).
 */
export async function reportError(event: OpsEvent): Promise<void> {
  try {
    const payload = buildOpsPayload(event);
    console.error(`[ops-alert] ${JSON.stringify(payload)}`);
    const url = process.env.OPS_ALERT_WEBHOOK_URL;
    if (!url) return;
    if (!shouldForward(`${event.source}|${event.message}`, Date.now())) return;
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: `[${payload.env}] ${event.source}: ${event.message}`, ...payload }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Monitoring must never take the app down.
  }
}

type RouteHandler<A extends unknown[]> = (...args: A) => Promise<Response>;

/**
 * Wrap a route handler (cron job, webhook) so any thrown error or 5xx
 * response is reported. Behaviour of the handler is unchanged: thrown
 * errors are re-thrown, responses are returned as-is.
 */
export function withMonitoring<A extends unknown[]>(source: string, handler: RouteHandler<A>): RouteHandler<A> {
  return async (...args: A) => {
    try {
      const res = await handler(...args);
      if (res.status >= 500) {
        await reportError({ source, message: `responded ${res.status}`, context: { status: res.status } });
      }
      return res;
    } catch (error) {
      await reportError({ source, message: "unhandled exception", error });
      throw error;
    }
  };
}

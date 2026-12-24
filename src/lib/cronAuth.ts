import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

/**
 * Shared authentication for scheduled-job (cron) endpoints (SEC-18).
 *
 * Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`. Rules:
 *  - Only that header is accepted. Secrets in the query string (`?secret=`)
 *    are ignored: URLs are written to access logs, proxies and referrers.
 *  - Fails closed. When CRON_SECRET is not configured nothing is accepted
 *    and the endpoint answers 500 (misconfiguration), never "allow".
 *  - Constant-time comparison.
 */

export type CronAuthStatus = "ok" | "unauthorized" | "misconfigured";

/** Constant-time string equality (length leak only). */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    // Still spend comparable time so the mismatch path is not trivially faster.
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

export function checkCronAuth(req: NextRequest | Request): CronAuthStatus {
  const secret = process.env.CRON_SECRET;
  if (!secret) return "misconfigured";
  const header = req.headers.get("authorization") || "";
  return safeEqual(header, `Bearer ${secret}`) ? "ok" : "unauthorized";
}

/** True only for a request carrying the correct cron bearer secret. */
export function isCronAuthorized(req: NextRequest | Request): boolean {
  return checkCronAuth(req) === "ok";
}

/**
 * For cron-only endpoints: returns null when authorized, otherwise the
 * response to send (500 if CRON_SECRET is unset, 401 if the header is wrong).
 */
export function requireCron(req: NextRequest | Request): NextResponse | null {
  const status = checkCronAuth(req);
  if (status === "ok") return null;
  return cronAuthFailureResponse(status);
}

export function cronAuthFailureResponse(status: Exclude<CronAuthStatus, "ok">): NextResponse {
  if (status === "misconfigured") {
    console.error("[cron] CRON_SECRET is not configured; refusing to run scheduled job");
    return NextResponse.json({ error: "Cron authentication is not configured" }, { status: 500 });
  }
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

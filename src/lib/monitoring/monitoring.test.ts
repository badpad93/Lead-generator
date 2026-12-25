import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { reportError, withMonitoring, buildOpsPayload, __resetOpsDedupe } from "./index";

/* Phase 0A — OPS-01 monitoring and alerting. No real network: fetch is stubbed. */

const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(String(_url && "ok")));
let errSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  __resetOpsDedupe();
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  delete process.env.OPS_ALERT_WEBHOOK_URL;
});
afterEach(() => {
  vi.unstubAllGlobals();
  errSpy.mockRestore();
});

describe("reportError", () => {
  it("always writes one structured [ops-alert] line", async () => {
    await reportError({ source: "cron:test", message: "boom", error: new Error("bad"), context: { status: 500 } });
    expect(errSpy).toHaveBeenCalledTimes(1);
    const line = String(errSpy.mock.calls[0][0]);
    expect(line.startsWith("[ops-alert] ")).toBe(true);
    const payload = JSON.parse(line.slice("[ops-alert] ".length));
    expect(payload).toMatchObject({ tag: "ops-alert", source: "cron:test", message: "boom", detail: "bad", context: { status: 500 } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards to OPS_ALERT_WEBHOOK_URL when configured, deduplicating repeats", async () => {
    process.env.OPS_ALERT_WEBHOOK_URL = "https://alerts.example.test/hook";
    await reportError({ source: "webhook:paypal", message: "responded 500" });
    await reportError({ source: "webhook:paypal", message: "responded 500" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://alerts.example.test/hook");
  });

  it("never throws even if forwarding fails", async () => {
    process.env.OPS_ALERT_WEBHOOK_URL = "https://alerts.example.test/hook";
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    await expect(reportError({ source: "x", message: "y" })).resolves.toBeUndefined();
  });

  it("payload contains only the declared fields", () => {
    const p = buildOpsPayload({ source: "s", message: "m" }, new Date("2026-01-01T00:00:00Z"));
    expect(Object.keys(p).sort()).toEqual(["at", "context", "env", "message", "severity", "source", "tag"]);
  });
});

describe("withMonitoring", () => {
  it("reports 5xx responses and returns them unchanged", async () => {
    const h = withMonitoring("cron:t", async () => new Response("x", { status: 503 }));
    const res = await h();
    expect(res.status).toBe(503);
    expect(String(errSpy.mock.calls[0][0])).toContain('"source":"cron:t"');
  });

  it("does not report successful responses", async () => {
    const h = withMonitoring("cron:t", async () => new Response("ok", { status: 200 }));
    await h();
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("reports and re-throws exceptions", async () => {
    const h = withMonitoring("cron:t", async () => { throw new Error("kaboom"); });
    await expect(h()).rejects.toThrow("kaboom");
    expect(String(errSpy.mock.calls[0][0])).toContain("kaboom");
  });
});

describe("coverage: every cron and webhook route is monitored", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return walk(p);
      return f === "route.ts" ? [p] : [];
    });
  // The QuickBooks webhook is byte-pinned by paymentIsolation.test.ts; its
  // uncaught errors are still reported via src/instrumentation.ts.
  const PINNED = new Set(["src/app/api/webhooks/quickbooks/route.ts"]);
  const routes = [...walk(join(root, "src/app/api/cron")), ...walk(join(root, "src/app/api/webhooks")), join(root, "src/app/api/digest/send/route.ts")]
    .map((p) => p.slice(root.length))
    .filter((p) => !PINNED.has(p));
  it.each(routes)("%s", (rel) => {
    const src = readFileSync(join(root, rel), "utf8");
    expect(src).toMatch(/export const (GET|POST) = withMonitoring\(/);
    expect(src).not.toMatch(/export async function (GET|POST)\(/);
  });

  it("instrumentation reports every uncaught server error", () => {
    const src = readFileSync(join(root, "src/instrumentation.ts"), "utf8");
    expect(src).toContain("export async function onRequestError");
    expect(src).toContain("reportError(");
  });
});

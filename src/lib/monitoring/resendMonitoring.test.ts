import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/* Phase 0A — OPS-01: a rejected or failed email raises an ops alert without leaking recipients or content. */

const state = vi.hoisted(() => ({
  result: { data: { id: "e1" }, error: null } as unknown,
  throwError: null as Error | null,
  reports: [] as Array<Record<string, unknown>>,
}));

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async () => {
        if (state.throwError) throw state.throwError;
        return state.result;
      },
    };
  },
}));
vi.mock("./index", () => ({
  reportError: async (e: Record<string, unknown>) => { state.reports.push(e); },
}));

const MSG = { from: "a@sender.test", to: "customer@example.test", subject: "Your private quote", html: "<p>secret body</p>" };

beforeEach(() => {
  state.result = { data: { id: "e1" }, error: null };
  state.throwError = null;
  state.reports = [];
});

describe("createResend", () => {
  it("does not alert on success and returns the provider result unchanged", async () => {
    const { createResend } = await import("./resend");
    const r = await createResend("k").emails.send(MSG);
    expect(r).toEqual({ data: { id: "e1" }, error: null });
    expect(state.reports).toHaveLength(0);
  });

  it("alerts when the provider rejects the email, and still returns its result", async () => {
    state.result = { data: null, error: { name: "validation_error", message: "Invalid `to` field: customer@example.test", statusCode: 422 } };
    const { createResend } = await import("./resend");
    const r = await createResend("k").emails.send(MSG);
    expect((r as { error: unknown }).error).toBeTruthy();
    expect(state.reports).toHaveLength(1);
    const rep = state.reports[0];
    expect(rep.source).toBe("email");
    expect((rep.context as Record<string, unknown>).statusCode).toBe(422);
    const serialized = JSON.stringify({ ...rep, error: { name: (rep.error as Error).name, message: (rep.error as Error).message } });
    expect(serialized).not.toContain("customer@example.test");
    expect(serialized).not.toContain("Your private quote");
    expect(serialized).not.toContain("secret body");
    expect(serialized).toContain("[redacted-email]");
  });

  it("alerts and re-throws when the send call throws", async () => {
    state.throwError = new Error("network down");
    const { createResend } = await import("./resend");
    await expect(createResend("k").emails.send(MSG)).rejects.toThrow("network down");
    expect(state.reports).toHaveLength(1);
    expect(state.reports[0].message).toBe("Email send failed");
  });
});

describe("every Resend client in the app is monitored", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return walk(p);
      return /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
    });

  it("no module constructs Resend directly except the monitored factory", () => {
    const root = process.cwd();
    const offenders = walk(join(root, "src"))
      .filter((f) => !f.endsWith("src/lib/monitoring/resend.ts"))
      .filter((f) => /new Resend\(|await import\("resend"\)/.test(readFileSync(f, "utf8")))
      .map((f) => f.replace(root + "/", ""));
    expect(offenders).toEqual([]);
  });
});

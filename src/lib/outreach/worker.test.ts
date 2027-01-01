import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
import { readOutreachConfig } from "./config";
import type { OutboxDb, OutboxRow } from "./outbox";
import type { SendOutcome } from "./provider";
import type { Recheck } from "./recheck";
import { processClaimed, runOutreachBatch, type WorkerDeps } from "./worker";

const READY = {
  APEX_OUTREACH_ENABLED: "true",
  APEX_OUTREACH_FROM: "James Padden <james@apexaivending.com>",
  APEX_OUTREACH_POSTAL_ADDRESS: "1 Test St, Testville",
  NEXT_PUBLIC_APP_URL: "https://vendingconnector.com",
  VERCEL_ENV: "production",
};
const ASSETS = { ok: true as const, attachments: [{ filename: "James Padden Signature.png", content: Buffer.from("x"), contentType: "image/png", contentId: "apex-signature" }], versions: {}, totalBytes: 1 };

function row(over: Partial<OutboxRow> = {}): OutboxRow {
  return {
    id: "00000000-0000-0000-0000-0000000000a1", idempotency_key: "apex:meeting_confirmed:v1:invitee:abc12345", template: "meeting_confirmed",
    template_version: "apex.meeting_confirmed.v1", recipient_email: "sam@example.test", render_input: { first_name: "Sam" },
    unsubscribe_token: "f".repeat(64), user_id: null, lead_id: null, booking_id: "b1", source: "automatic", attempts: 0, lease_token: "lease-1", ...over,
  };
}

type Call = { name: string; args: Record<string, unknown> };
function fakeDb(rpc: Record<string, unknown>) {
  const calls: Call[] = [];
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: name in rpc ? rpc[name] : null, error: null };
    },
    from: () => {
      throw new Error("the worker must not touch tables directly");
    },
  };
  return { db: db as unknown as OutboxDb, calls };
}

const OK_MEETING: Recheck = { kind: "ok", firstName: "Sam", meeting: { startUtc: "2027-03-15T18:00:00Z", timeZone: "America/Chicago" } };

function deps(over: Partial<WorkerDeps> & { rpc?: Record<string, unknown>; outcome?: SendOutcome } = {}) {
  const { db, calls } = fakeDb({ begin_outreach_attempt: true, finish_outreach_message: "accepted", ...over.rpc });
  const send = vi.fn(async () => over.outcome ?? ({ kind: "accepted", messageId: "msg_1" } as SendOutcome));
  const d: WorkerDeps = {
    db, config: readOutreachConfig(READY), flagEnabled: async () => true,
    recheck: async () => OK_MEETING, loadAssets: async () => ASSETS, send, ...over,
  };
  return { d, calls, send };
}

const names = (calls: Call[]) => calls.map((c) => c.name);
const finishArgs = (calls: Call[]) => calls.find((c) => c.name === "finish_outreach_message")?.args;

describe("processClaimed", () => {
  it("begins, sends once and records the provider's message id", async () => {
    const { d, calls, send } = deps();
    expect(await processClaimed(row(), d)).toBe("accepted");
    expect(names(calls)).toEqual(["begin_outreach_attempt", "finish_outreach_message"]);
    expect(finishArgs(calls)).toMatchObject({ p_outcome: "accepted", p_message_id: "msg_1", p_lease_token: "lease-1" });
    const [msg] = send.mock.calls[0] as unknown as [{ to: string; idempotencyKey: string; unsubscribeUrl: string; email: { subject: string; text: string } }];
    expect(msg.to).toBe("sam@example.test");
    expect(msg.idempotencyKey).toBe("apex:meeting_confirmed:v1:invitee:abc12345");
    expect(msg.unsubscribeUrl).toBe(`https://vendingconnector.com/unsubscribe/${"f".repeat(64)}`);
    expect(msg.email.subject).toBe("Confirming Our Upcoming Call | Apex AI Vending");
    expect(msg.email.text).toContain("Monday, March 15, 2027 at 1:00 PM CDT");
  });

  it.each([
    [{ kind: "retry", code: "rate_limit_exceeded", statusCode: 429 }, "retry", "rate_limit_exceeded"],
    [{ kind: "failed", code: "validation_error", statusCode: 422 }, "failed", "validation_error"],
    [{ kind: "uncertain", code: "application_error" }, "uncertain", "application_error"],
    [{ kind: "blocked", code: "provider_not_configured" }, "retry", "provider_not_configured"],
  ] as const)("records %o as %s", async (outcome, recorded, code) => {
    const { d, calls } = deps({ outcome: outcome as SendOutcome });
    await processClaimed(row(), d);
    expect(finishArgs(calls)).toMatchObject({ p_outcome: recorded, p_code: code, p_message_id: null });
  });

  it("does not contact the provider when the database refuses to begin", async () => {
    const { d, calls, send } = deps({ rpc: { begin_outreach_attempt: false } });
    expect(await processClaimed(row(), d)).toBe("not_started");
    expect(send).not.toHaveBeenCalled();
    expect(names(calls)).toEqual(["begin_outreach_attempt"]);
  });

  it.each([
    ["a canceled booking", { recheck: async (): Promise<Recheck> => ({ kind: "cancel", code: "booking_canceled" }) }, { p_outcome: "cancelled", p_code: "booking_canceled" }],
    ["a pending eligibility check", { recheck: async (): Promise<Recheck> => ({ kind: "hold", code: "eligibility_check_pending", seconds: 21600 }) }, { p_outcome: "held", p_code: "eligibility_check_pending", p_hold_seconds: 21600 }],
    ["a missing approved file", { loadAssets: async () => ({ ok: false as const, problems: [{ key: "signature" as const, code: "not_pinned" as const }] }) }, { p_outcome: "held", p_code: "assets_not_pinned", p_hold_seconds: 3600 }],
    ["a meeting time that cannot be shown", { recheck: async (): Promise<Recheck> => ({ kind: "ok", firstName: "Sam" }) }, { p_outcome: "failed", p_code: "render_failed" }],
    ["a staging recipient outside the test list", { config: readOutreachConfig({ ...READY, VERCEL_ENV: "preview", APEX_OUTREACH_TEST_RECIPIENTS: "qa@example.test" }) }, { p_outcome: "failed", p_code: "recipient_not_allowed_outside_production" }],
    ["incomplete settings", { config: readOutreachConfig({ ...READY, APEX_OUTREACH_POSTAL_ADDRESS: "" }) }, { p_outcome: "held", p_code: "postal_address_missing" }],
  ])("records %s without beginning or sending", async (_label, over, expected) => {
    const { d, calls, send } = deps({ ...(over as Partial<WorkerDeps>), rpc: { finish_outreach_message: "x" } });
    await processClaimed(row(), d);
    expect(send).not.toHaveBeenCalled();
    expect(names(calls)).toEqual(["finish_outreach_message"]);
    expect(finishArgs(calls)).toMatchObject(expected);
  });

  it("reports a lease that another worker took over", async () => {
    const { d } = deps({ rpc: { finish_outreach_message: null } });
    expect(await processClaimed(row(), d)).toBe("lease_lost");
  });
});

describe("runOutreachBatch", () => {
  it("claims nothing while the flag is off or the settings are incomplete", async () => {
    const off = deps({ flagEnabled: async () => false });
    expect(await runOutreachBatch(off.d)).toEqual({ skipped: "flag_off", claimed: 0, results: {} });
    const unset = deps({ config: readOutreachConfig({}) });
    expect(await runOutreachBatch(unset.d)).toEqual({ skipped: "disabled", claimed: 0, results: {} });
    expect([...off.calls, ...unset.calls]).toEqual([]);
  });

  it("processes each claimed email and counts an unexpected error without stopping", async () => {
    const rows = [row(), row({ id: "00000000-0000-0000-0000-0000000000a2" }), row({ id: "00000000-0000-0000-0000-0000000000a3" })];
    let n = 0;
    const { d, calls } = deps({
      rpc: { claim_outreach_messages: rows },
      loadAssets: async () => {
        n += 1;
        if (n === 2) throw new Error("storage down");
        return ASSETS;
      },
    });
    expect(await runOutreachBatch(d, 5)).toEqual({ claimed: 3, results: { accepted: 2, error: 1 } });
    expect(calls[0]).toEqual({ name: "claim_outreach_messages", args: { p_limit: 5, p_lease_seconds: 300 } });
  });
});

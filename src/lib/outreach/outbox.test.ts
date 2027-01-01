import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { beginAttempt, claimBatch, enqueueOutreach, finishMessage, outreachKey, type OutboxDb, type OutboxRow } from "./outbox";

type Err = { code: string } | null;
function fakeDb(opts: { insertError?: Err; rpcError?: Err; rpcData?: unknown } = {}) {
  const inserted: Record<string, unknown>[] = [];
  const rpcs: { name: string; args: unknown }[] = [];
  const db = {
    from: (table: string) => ({
      insert: (r: Record<string, unknown>) => {
        inserted.push({ table, ...r });
        const result = opts.insertError ? { data: null, error: opts.insertError } : { data: { id: "new-id" }, error: null };
        return { select: () => ({ single: async () => result }) };
      },
    }),
    rpc: async (name: string, args: unknown) => {
      rpcs.push({ name, args });
      return { data: opts.rpcData ?? null, error: opts.rpcError ?? null };
    },
  };
  return { db: db as unknown as OutboxDb, inserted, rpcs };
}

const NOW = new Date("2027-02-01T12:00:00Z");
const KEY_RULE = /^[A-Za-z0-9:_.-]{16,256}$/;

describe("outreachKey", () => {
  it("is stable per stage, copy version and customer, and fits the database rule", () => {
    const key = outreachKey("welcome", "user", "2f9c7a4e-8d1b-4c3a-9e2f-1a2b3c4d5e6f");
    expect(key).toBe("apex:welcome:v1:user:2f9c7a4e-8d1b-4c3a-9e2f-1a2b3c4d5e6f");
    expect(key).toMatch(KEY_RULE);
    expect(outreachKey("meeting_confirmed", "invitee", "ABCDEFGH1234")).toBe("apex:meeting_confirmed:v1:invitee:ABCDEFGH1234");
  });

  it.each(["short", "has space 123456", "a:b:c:defghij", "../../etc/passwd"])("refuses an unsafe id %j", (id) => {
    expect(() => outreachKey("post_intro", "lead", id)).toThrow("unsafe key id");
  });
});

describe("enqueueOutreach", () => {
  const base = { template: "welcome" as const, idempotencyKey: "apex:welcome:v1:user:abcdefgh", recipientEmail: "  Sam@Example.TEST ", firstName: "  Sam  ", source: "automatic" as const, userId: "u1" };

  it("stores a normalized row with the current copy version and a send window", async () => {
    const { db, inserted } = fakeDb();
    expect(await enqueueOutreach(db, base, NOW)).toEqual({ queued: true, id: "new-id" });
    expect(inserted[0]).toMatchObject({
      table: "outreach_messages", recipient_email: "sam@example.test", render_input: { first_name: "Sam" }, template_version: "apex.welcome.v1",
      source: "automatic", user_id: "u1", lead_id: null, booking_id: null, send_before: "2027-02-04T12:00:00.000Z",
    });
  });

  it("bounds the confirmation by its meeting, not by a fixed window", async () => {
    const { db, inserted } = fakeDb();
    await enqueueOutreach(db, { ...base, template: "meeting_confirmed", idempotencyKey: "apex:meeting_confirmed:v1:invitee:abcdefgh", bookingId: "b1" }, NOW);
    expect(inserted[0]).toMatchObject({ template_version: "apex.meeting_confirmed.v1", send_before: null, booking_id: "b1" });
    await enqueueOutreach(db, { ...base, sendBefore: new Date("2027-02-02T00:00:00Z") }, NOW);
    expect(inserted[1].send_before).toBe("2027-02-02T00:00:00.000Z");
  });

  it("reports a second request for the same email as a duplicate, and other failures as errors", async () => {
    expect(await enqueueOutreach(fakeDb({ insertError: { code: "23505" } }).db, base, NOW)).toEqual({ queued: false, reason: "duplicate", code: "23505" });
    expect(await enqueueOutreach(fakeDb({ insertError: { code: "42501" } }).db, base, NOW)).toEqual({ queued: false, reason: "error", code: "42501" });
  });
});

describe("claim, begin and finish", () => {
  const row = { id: "r1", lease_token: "t1" } as OutboxRow;

  it("passes the lease token and detail through, and fails loudly when the database does", async () => {
    const claim = fakeDb({ rpcData: [row] });
    expect(await claimBatch(claim.db, 7)).toEqual([row]);
    expect(claim.rpcs[0]).toEqual({ name: "claim_outreach_messages", args: { p_limit: 7, p_lease_seconds: 300 } });
    await expect(claimBatch(fakeDb({ rpcError: { code: "42883" } }).db, 1)).rejects.toThrow("claim failed (42883)");

    const fin = fakeDb({ rpcData: "held" });
    expect(await finishMessage(fin.db, row, "held", { code: "assets_not_pinned", holdSeconds: 3600 })).toBe("held");
    expect(fin.rpcs[0].args).toEqual({ p_id: "r1", p_lease_token: "t1", p_outcome: "held", p_message_id: null, p_code: "assets_not_pinned", p_hold_seconds: 3600 });
    await expect(finishMessage(fakeDb({ rpcError: { code: "22023" } }).db, row, "accepted")).rejects.toThrow("finish failed (22023)");
  });

  it("treats anything but an explicit yes from begin as no", async () => {
    expect(await beginAttempt(fakeDb({ rpcData: true }).db, row)).toBe(true);
    expect(await beginAttempt(fakeDb({ rpcData: false }).db, row)).toBe(false);
    expect(await beginAttempt(fakeDb({ rpcData: true, rpcError: { code: "57014" } }).db, row)).toBe(false);
  });
});

describe("argument names", () => {
  it("match the migration's function parameters exactly", async () => {
    const sql = readFileSync(new URL("../../../supabase/migrations/20270101200000_outreach_outbox.sql", import.meta.url), "utf8");
    const params = (fn: string) => [...(sql.match(new RegExp(`FUNCTION public\\.${fn}\\(([^)]*)\\)`))?.[1] ?? "").matchAll(/\b(p_\w+)/g)].map((m) => m[1]);
    const { db, rpcs } = fakeDb({ rpcData: [] });
    const row = { id: "r1", lease_token: "t1" } as OutboxRow;
    await claimBatch(db, 1);
    await beginAttempt(db, row);
    await finishMessage(db, row, "failed");
    for (const call of rpcs) expect(Object.keys(call.args as object)).toEqual(params(call.name));
  });
});

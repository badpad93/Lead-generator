import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";

/* Synthetic signed deliveries only. No network, no database. */
const db = vi.hoisted(() => ({ rpc: vi.fn<(name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>>() }));
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: db }));
import { POST } from "./route";

const KEY = "synthetic-signing-key-for-tests-only-0123456789";
const API = "https://api.calendly.com";
const USER = `${API}/users/FOUNDER`;
const TYPE = `${API}/event_types/INTRO`;
const invitee = (id: string) => `${API}/scheduled_events/EV${id}/invitees/IN${id}`;
const now = () => Math.floor(Date.now() / 1000);

function delivery(over: { event?: string; created_by?: string; payload?: object; meeting?: object } = {}) {
  return {
    event: over.event ?? "invitee.created",
    created_at: "2027-03-01T15:00:00.000000Z",
    created_by: over.created_by ?? USER,
    payload: {
      uri: invitee("2"), email: "Sam@Example.test", name: "Sam Synthetic", first_name: "Sam", timezone: "America/New_York",
      status: "active", rescheduled: false, old_invitee: null, new_invitee: null,
      questions_and_answers: [{ question: "Phone", answer: "555-0100" }],
      scheduled_event: {
        uri: `${API}/scheduled_events/EV2`, event_type: TYPE, start_time: "2027-03-15T14:00:00.000000Z", end_time: "2027-03-15T14:30:00.000000Z",
        event_memberships: [{ user: USER }], ...over.meeting,
      },
      ...over.payload,
    },
  };
}
// Independent of the code under test: signed straight from the documented recipe.
function header(raw: string, t = now(), key = KEY) {
  return `t=${t},v1=${createHmac("sha256", key).update(t + "." + raw).digest("hex")}`;
}
function post(raw: string, signature: string | null = header(raw)) {
  const headers: Record<string, string> = signature === null ? {} : { "Calendly-Webhook-Signature": signature };
  return POST(new NextRequest("http://localhost/api/webhooks/calendly", { method: "POST", body: raw, headers }));
}
const send = (body: unknown) => post(JSON.stringify(body));

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  db.rpc.mockReset().mockResolvedValue({ data: "recorded", error: null });
  vi.stubEnv("CALENDLY_WEBHOOK_SIGNING_KEY", KEY);
  vi.stubEnv("CALENDLY_USER_URI", USER);
  vi.stubEnv("CALENDLY_EVENT_TYPES", `either=${TYPE}`);
});
afterEach(() => {
  vi.unstubAllEnvs();
  errors.mockRestore();
});

describe("signature", () => {
  const raw = JSON.stringify(delivery());
  it.each([
    ["missing", null],
    ["empty", ""],
    ["no timestamp", `v1=${"a".repeat(64)}`],
    ["not hex", `t=${now()},v1=${"z".repeat(64)}`],
    ["wrong key", header(raw, now(), "another-key-another-key-another-key-00")],
    ["other body", header(raw + " ")],
    ["timestamp changed", header(raw).replace(/^t=\d+/, `t=${now() - 1}`)],
    ["replayed after the window", header(raw, now() - 200)],
    ["from the future", header(raw, now() + 200)],
  ])("refuses a signature that is %s", async (_label, signature) => {
    expect((await post(raw, signature)).status).toBe(401);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("verifies the raw text, including spacing a re-serializer would lose", async () => {
    expect((await post(JSON.stringify(delivery(), null, 3))).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it.each(["CALENDLY_WEBHOOK_SIGNING_KEY", "CALENDLY_USER_URI", "CALENDLY_EVENT_TYPES"])("stays closed without %s", async (name) => {
    vi.stubEnv(name, "");
    expect((await post(raw)).status).toBe(503);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});

describe("bookings", () => {
  it("records a booking with only the fields it needs", async () => {
    expect((await send(delivery())).status).toBe(200);
    const [name, args] = db.rpc.mock.calls[0];
    expect(name).toBe("record_calendly_delivery");
    expect(args).toMatchObject({ p_event: "invitee.created", p_invitee_uri: invitee("2"), p_email: "sam@example.test", p_event_kind: "either", p_timezone: "America/New_York" });
    expect(JSON.stringify(args)).not.toMatch(/Synthetic|555-0100/);
  });
  it("carries both halves of a reschedule", async () => {
    await send(delivery({ event: "invitee.canceled", payload: { status: "canceled", rescheduled: true, new_invitee: invitee("3") } }));
    await send(delivery({ payload: { old_invitee: invitee("1") } }));
    expect(db.rpc.mock.calls[0][1]).toMatchObject({ p_event: "invitee.canceled", p_rescheduled: true, p_old_invitee_uri: null, p_new_invitee_uri: invitee("3") });
    expect(db.rpc.mock.calls[1][1]).toMatchObject({ p_event: "invitee.created", p_rescheduled: false, p_old_invitee_uri: invitee("1"), p_new_invitee_uri: null });
  });
  it("acknowledges a repeat", async () => {
    db.rpc.mockResolvedValue({ data: "duplicate", error: null });
    expect(await (await send(delivery())).json()).toEqual({ ok: true, result: "duplicate" });
  });
  it("asks for a retry when the write fails", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await send(delivery())).status).toBe(500);
  });
  it.each([
    ["another account", { created_by: `${API}/users/OTHER` }],
    ["another host", { meeting: { event_memberships: [{ user: `${API}/users/OTHER` }] } }],
    ["another event type", { meeting: { event_type: `${API}/event_types/PERSONAL` } }],
    ["another event", { event: "invitee_no_show.created" }],
  ])("acknowledges but never stores %s", async (_label, over) => {
    expect(await (await send(delivery(over))).json()).toEqual({ ok: true, result: "ignored" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it.each([
    ["an invitee link on another host", { payload: { uri: "https://evil.example/scheduled_events/EV2/invitees/IN2" } }],
    ["a reschedule link on another host", { payload: { old_invitee: "https://evil.example/x" } }],
    ["an invitee from a different meeting", { payload: { uri: invitee("9") } }],
    ["a status that contradicts the event", { payload: { status: "canceled" } }],
    ["a bad email", { payload: { email: "private-value" } }],
  ])("alerts on %s without storing or logging its values", async (_label, over) => {
    expect(await (await send(delivery(over))).json()).toEqual({ ok: true, result: "not_understood" });
    expect(db.rpc).not.toHaveBeenCalled();
    expect(errors).toHaveBeenCalled();
    expect(JSON.stringify(errors.mock.calls)).not.toMatch(/evil|private-value|example\.test/i);
  });
});

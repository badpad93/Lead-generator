import { describe, expect, it } from "vitest";
import type { OutboxDb, OutboxRow } from "./outbox";
import { recheckMessage } from "./recheck";

const NOW = new Date("2027-03-15T12:00:00Z");
const BOOKING = { status: "active", start_at: "2027-03-15T18:00:00Z", invitee_email_normalized: "sam@example.test", invitee_first_name: "Samuel", invitee_timezone: "America/Chicago" };

function db(result: { data: unknown; error: unknown }) {
  const seen: string[] = [];
  const client = {
    from: (table: string) => {
      seen.push(table);
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => result };
      return chain;
    },
  };
  return { client: client as unknown as OutboxDb, seen };
}

function row(over: Partial<OutboxRow> = {}): OutboxRow {
  return { template: "meeting_confirmed", booking_id: "b1", recipient_email: "sam@example.test", render_input: { first_name: "Sam" }, ...over } as OutboxRow;
}

describe("recheckMessage: meeting confirmation", () => {
  it("returns the booking's current time, zone and name for an active future call", async () => {
    const { client, seen } = db({ data: BOOKING, error: null });
    expect(await recheckMessage(row(), client, NOW)).toEqual({
      kind: "ok", firstName: "Samuel", meeting: { startUtc: "2027-03-15T18:00:00Z", timeZone: "America/Chicago" },
    });
    expect(seen).toEqual(["outreach_bookings"]);
    expect(await recheckMessage(row(), db({ data: { ...BOOKING, invitee_first_name: null }, error: null }).client, NOW)).toMatchObject({ firstName: "Sam" });
  });

  it.each([
    ["no booking link", row({ booking_id: null }), { data: BOOKING, error: null }, { kind: "cancel", code: "booking_missing" }],
    ["a booking that no longer exists", row(), { data: null, error: null }, { kind: "cancel", code: "booking_missing" }],
    ["a canceled booking", row(), { data: { ...BOOKING, status: "canceled" }, error: null }, { kind: "cancel", code: "booking_canceled" }],
    ["a call that already started", row(), { data: { ...BOOKING, start_at: "2027-03-15T12:00:00Z" }, error: null }, { kind: "cancel", code: "meeting_passed" }],
    ["a recipient who is not the invitee", row({ recipient_email: "other@example.test" }), { data: BOOKING, error: null }, { kind: "cancel", code: "recipient_mismatch" }],
    ["a failed lookup", row(), { data: null, error: { code: "57014" } }, { kind: "hold", code: "booking_lookup_failed", seconds: 600 }],
  ])("does not send for %s", async (_label, r, result, expected) => {
    expect(await recheckMessage(r, db(result).client, NOW)).toEqual(expected);
  });
});

describe("recheckMessage: emails whose eligibility checks are not built yet", () => {
  it.each(["welcome", "post_intro"] as const)("holds %s without reading anything", async (template) => {
    const { client, seen } = db({ data: BOOKING, error: null });
    expect(await recheckMessage(row({ template }), client, NOW)).toEqual({ kind: "hold", code: "eligibility_check_pending", seconds: 21600 });
    expect(seen).toEqual([]);
  });
});

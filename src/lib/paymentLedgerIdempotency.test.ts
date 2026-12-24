import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Duplicate payment processing: two concurrent deliveries of the same
 * provider event race on payment_events' UNIQUE (provider, event_id). The
 * loser must report the event as already handled instead of throwing (the
 * QuickBooks webhook used to swallow the throw and process it again).
 */
const state = { existing: null as Record<string, unknown> | null, insertError: null as { code: string } | null, selects: 0 };
const winner = { id: "EV-WINNER", provider: "quickbooks", event_id: "qb:1", processed_at: null };

vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: () => {
      const b: Record<string, unknown> = {};
      let inserting = false;
      b.select = () => b;
      b.eq = () => b;
      b.insert = () => ((inserting = true), b);
      b.maybeSingle = async () => {
        state.selects++;
        // first read: nothing yet; read after the unique violation: the winner's row
        return { data: state.selects === 1 ? state.existing : winner, error: null };
      };
      b.single = async () =>
        inserting && state.insertError
          ? { data: null, error: state.insertError }
          : { data: { id: "EV-NEW", processed_at: null }, error: null };
      return b;
    },
  },
}));

import { recordPaymentEvent } from "./paymentLedger";

const args = { provider: "quickbooks" as const, eventId: "qb:1", eventType: "Payment.Create", signatureVerified: true, payload: {} };

beforeEach(() => {
  state.existing = null;
  state.insertError = null;
  state.selects = 0;
});

describe("recordPaymentEvent idempotency", () => {
  it("first delivery creates the event and processes it", async () => {
    const r = await recordPaymentEvent(args);
    expect(r).toEqual({ event: { id: "EV-NEW", processed_at: null }, alreadyProcessed: false });
  });

  it("a processed event is reported as already processed", async () => {
    state.existing = { id: "EV-OLD", processed_at: "2026-12-01T00:00:00Z" };
    expect((await recordPaymentEvent(args)).alreadyProcessed).toBe(true);
  });

  it("losing the insert race (unique violation) skips instead of re-processing", async () => {
    state.insertError = { code: "23505" };
    const r = await recordPaymentEvent(args);
    expect(r.alreadyProcessed).toBe(true);
    expect(r.event.id).toBe("EV-WINNER");
  });

  it("other insert errors still throw", async () => {
    state.insertError = { code: "08006" };
    await expect(recordPaymentEvent(args)).rejects.toEqual({ code: "08006" });
  });
});

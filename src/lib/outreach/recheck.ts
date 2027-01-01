import type { OutboxDb, OutboxRow } from "./outbox";

/**
 * The last look before an email goes out. The database has already checked
 * the kill switch, suppression and the send window; this checks what only
 * the email's own facts can answer.
 */
export type Recheck =
  | { kind: "ok"; firstName: string | null; meeting?: { startUtc: string; timeZone: string | null } }
  | { kind: "cancel"; code: string }
  | { kind: "hold"; code: string; seconds: number };

interface BookingFacts {
  status: string;
  start_at: string;
  invitee_email_normalized: string;
  invitee_first_name: string | null;
  invitee_timezone: string | null;
}

/** A confirmation goes only for an active booking, before the call, to the person who booked it. */
async function recheckMeeting(row: OutboxRow, db: OutboxDb, now: Date): Promise<Recheck> {
  if (!row.booking_id) return { kind: "cancel", code: "booking_missing" };
  const { data, error } = await db
    .from("outreach_bookings")
    .select("status, start_at, invitee_email_normalized, invitee_first_name, invitee_timezone")
    .eq("id", row.booking_id)
    .maybeSingle();
  if (error) return { kind: "hold", code: "booking_lookup_failed", seconds: 600 };
  return data ? bookingVerdict(data as BookingFacts, row, now) : { kind: "cancel", code: "booking_missing" };
}

function bookingVerdict(booking: BookingFacts, row: OutboxRow, now: Date): Recheck {
  if (booking.status !== "active") return { kind: "cancel", code: "booking_canceled" };
  if (Date.parse(booking.start_at) <= now.getTime()) return { kind: "cancel", code: "meeting_passed" };
  if (booking.invitee_email_normalized !== row.recipient_email) return { kind: "cancel", code: "recipient_mismatch" };
  return {
    kind: "ok",
    firstName: booking.invitee_first_name ?? row.render_input.first_name ?? null,
    meeting: { startUtc: booking.start_at, timeZone: booking.invitee_timezone },
  };
}

/**
 * Welcome and next-steps emails are held until their own eligibility checks
 * exist (verified operator account and permission for the welcome; a staff
 * "completed, interested" outcome for next steps), so nothing goes early.
 */
export async function recheckMessage(row: OutboxRow, db: OutboxDb, now: Date = new Date()): Promise<Recheck> {
  if (row.template === "meeting_confirmed") return recheckMeeting(row, db, now);
  return { kind: "hold", code: "eligibility_check_pending", seconds: 6 * 3600 };
}

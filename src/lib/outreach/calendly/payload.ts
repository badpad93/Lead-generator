import { z } from "zod";
import type { CalendlySettings, EventKind } from "./settings";

/**
 * Turns a verified delivery into the few fields the campaign keeps. Answers to
 * booking questions, the full name, phone and cancel reason are never read.
 */
const ID = "[A-Za-z0-9_-]+";
const inviteeUri = z.string().regex(new RegExp(`^https://api\\.calendly\\.com/scheduled_events/${ID}/invitees/${ID}$`));
const eventUri = z.string().regex(new RegExp(`^https://api\\.calendly\\.com/scheduled_events/${ID}$`));
const instant = z.iso.datetime({ offset: true });

const deliverySchema = z.object({
  event: z.enum(["invitee.created", "invitee.canceled"]),
  created_at: instant,
  created_by: z.string(),
  payload: z.object({
    uri: inviteeUri,
    email: z.email().max(320),
    first_name: z.string().nullish(),
    timezone: z.string().nullish(),
    status: z.enum(["active", "canceled"]),
    rescheduled: z.boolean(),
    old_invitee: inviteeUri.nullish(),
    new_invitee: inviteeUri.nullish(),
    scheduled_event: z.object({
      uri: eventUri,
      event_type: z.string().nullish(),
      start_time: instant,
      end_time: instant,
      event_memberships: z.array(z.object({ user: z.string() })),
    }),
  }),
});

export interface BookingDelivery {
  event: "invitee.created" | "invitee.canceled";
  occurredAt: string;
  inviteeUri: string;
  scheduledEventUri: string;
  eventTypeUri: string;
  eventKind: EventKind;
  email: string;
  firstName: string | null;
  timezone: string | null;
  startAt: string;
  endAt: string;
  rescheduled: boolean;
  oldInviteeUri: string | null;
  newInviteeUri: string | null;
}

export type ParsedDelivery =
  | { kind: "booking"; booking: BookingDelivery }
  | { kind: "ignored"; reason: "other_event" | "other_account" | "other_event_type" }
  | { kind: "invalid"; fields: string[] };

const envelopeSchema = z.object({ event: z.string() });

function knownTimezone(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone ? value : null;
  } catch {
    return null;
  }
}

function consistent(d: Delivery): boolean {
  const { payload: p, event } = d;
  const belongsToEvent = p.uri.startsWith(`${p.scheduled_event.uri}/invitees/`);
  const inOrder = Date.parse(p.scheduled_event.start_time) < Date.parse(p.scheduled_event.end_time);
  return belongsToEvent && inOrder && p.status === (event === "invitee.created" ? "active" : "canceled");
}

type Delivery = z.infer<typeof deliverySchema>;

function belongsToAccount(d: Delivery, userUri: string): boolean {
  return d.created_by === userUri && d.payload.scheduled_event.event_memberships.some((m) => m.user === userUri);
}

function toBooking(d: Delivery, eventTypeUri: string, eventKind: EventKind): BookingDelivery {
  const { payload: p } = d;
  return {
    event: d.event,
    occurredAt: d.created_at,
    inviteeUri: p.uri,
    scheduledEventUri: p.scheduled_event.uri,
    eventTypeUri,
    eventKind,
    email: p.email.trim().toLowerCase(),
    firstName: p.first_name?.trim().slice(0, 100) || null,
    timezone: knownTimezone(p.timezone),
    startAt: p.scheduled_event.start_time,
    endAt: p.scheduled_event.end_time,
    rescheduled: p.rescheduled,
    oldInviteeUri: p.old_invitee ?? null,
    newInviteeUri: p.new_invitee ?? null,
  };
}

const BOOKING_EVENTS = ["invitee.created", "invitee.canceled"];

export function parseDelivery(body: unknown, settings: CalendlySettings): ParsedDelivery {
  const envelope = envelopeSchema.safeParse(body);
  if (!envelope.success) return { kind: "invalid", fields: ["event"] };
  if (!BOOKING_EVENTS.includes(envelope.data.event)) return { kind: "ignored", reason: "other_event" };
  const parsed = deliverySchema.safeParse(body);
  if (!parsed.success) return { kind: "invalid", fields: [...new Set(parsed.error.issues.map((i) => i.path.join(".")))] };
  if (!belongsToAccount(parsed.data, settings.userUri)) return { kind: "ignored", reason: "other_account" };
  const eventTypeUri = parsed.data.payload.scheduled_event.event_type ?? "";
  const eventKind = settings.eventTypes.get(eventTypeUri);
  if (!eventKind) return { kind: "ignored", reason: "other_event_type" };
  if (!consistent(parsed.data)) return { kind: "invalid", fields: ["inconsistent"] };
  return { kind: "booking", booking: toBooking(parsed.data, eventTypeUri, eventKind) };
}

import { NextRequest, NextResponse } from "next/server";
import { reportError, withMonitoring } from "@/lib/monitoring";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { parseDelivery, type BookingDelivery } from "@/lib/outreach/calendly/payload";
import { readCalendlySettings, type CalendlySettings } from "@/lib/outreach/calendly/settings";
import { CALENDLY_SIGNATURE_HEADER, verifyCalendlySignature } from "@/lib/outreach/calendly/signature";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 256 * 1024;

/**
 * Calendly booking webhook. It records the booking and answers; it never
 * sends email. The receipt and the booking change commit together before the
 * 2xx, so a failed write is retried by Calendly and a repeat changes nothing.
 *
 * Calendly disables a subscription after 24 hours of failures, so a signed
 * delivery that we do not want, or cannot read, is acknowledged (the second
 * with an alert) instead of being refused again and again.
 */
async function recordBooking(b: BookingDelivery) {
  return supabaseAdmin.rpc("record_calendly_delivery", {
    p_event: b.event,
    p_occurred_at: b.occurredAt,
    p_invitee_uri: b.inviteeUri,
    p_scheduled_event_uri: b.scheduledEventUri,
    p_event_type_uri: b.eventTypeUri,
    p_event_kind: b.eventKind,
    p_email: b.email,
    p_first_name: b.firstName,
    p_timezone: b.timezone,
    p_start_at: b.startAt,
    p_end_at: b.endAt,
    p_rescheduled: b.rescheduled,
    p_old_invitee_uri: b.oldInviteeUri,
    p_new_invitee_uri: b.newInviteeUri,
  });
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function handleVerified(raw: string, settings: CalendlySettings) {
  const delivery = parseDelivery(parseJson(raw), settings);
  if (delivery.kind === "ignored") return NextResponse.json({ ok: true, result: "ignored" });
  if (delivery.kind === "invalid") {
    // Field names only: the values can hold personal details.
    await reportError({ source: "webhook:calendly", message: "signed delivery not understood", context: { fields: delivery.fields.join(",") } });
    return NextResponse.json({ ok: true, result: "not_understood" });
  }
  const { data, error } = await recordBooking(delivery.booking);
  if (error) return NextResponse.json({ error: "Not recorded" }, { status: 500 });
  return NextResponse.json({ ok: true, result: data });
}

async function monitoredPOST(req: NextRequest) {
  const settings = readCalendlySettings();
  if (!settings) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return NextResponse.json({ error: "Too large" }, { status: 413 });
  const raw = await req.text();
  const check = verifyCalendlySignature(raw, req.headers.get(CALENDLY_SIGNATURE_HEADER), settings.signingKey);
  if (!check.ok) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  return handleVerified(raw, settings);
}

export const POST = withMonitoring("webhook:calendly", monitoredPOST);

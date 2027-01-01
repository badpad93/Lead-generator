-- Apex outreach B1: Calendly booking receipts and current booking state.
--
-- STAGED, NOT APPLIED. Order: local harness, staging, then production (owner).
-- Additive and idempotent: new objects only. Nothing here sends email.
-- Independent of the outreach outbox migration; either may be applied first.
-- Rollback: delete the Calendly subscription and unset its settings; the
-- tables can stay.
--
-- Service role only: RLS on with no policies, and no anon/authenticated grants.

BEGIN;

-- One row per delivery that changed something. No names, emails or payloads.
CREATE TABLE IF NOT EXISTS public.outreach_webhook_receipts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider     text NOT NULL DEFAULT 'calendly' CHECK (provider = 'calendly'),
  event_type   text NOT NULL CHECK (event_type IN ('invitee.created', 'invitee.canceled')),
  resource_uri text NOT NULL,
  occurred_at  timestamptz NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, event_type, resource_uri)
);

CREATE TABLE IF NOT EXISTS public.outreach_bookings (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitee_uri                 text NOT NULL UNIQUE,
  scheduled_event_uri         text NOT NULL,
  event_type_uri              text NOT NULL,
  event_kind                  text NOT NULL CHECK (event_kind IN ('intro', 'strategy', 'either')),
  invitee_email_normalized    text NOT NULL CHECK (invitee_email_normalized = lower(btrim(invitee_email_normalized))),
  invitee_first_name          text,
  invitee_timezone            text,
  start_at                    timestamptz NOT NULL,
  end_at                      timestamptz NOT NULL,
  status                      text NOT NULL CHECK (status IN ('active', 'canceled')),
  rescheduled_from_invitee_uri text,
  rescheduled_to_invitee_uri  text,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at)
);
CREATE INDEX IF NOT EXISTS outreach_bookings_email_idx ON public.outreach_bookings (invitee_email_normalized);
CREATE INDEX IF NOT EXISTS outreach_bookings_start_idx ON public.outreach_bookings (start_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS outreach_bookings_from_idx ON public.outreach_bookings (rescheduled_from_invitee_uri);

-- Records a verified delivery. Canceled is final for an invitee, and a booking
-- that another one replaced is canceled, so every delivery order ends the same.
CREATE OR REPLACE FUNCTION public.record_calendly_delivery(
  p_event text, p_occurred_at timestamptz, p_invitee_uri text, p_scheduled_event_uri text,
  p_event_type_uri text, p_event_kind text, p_email text, p_first_name text, p_timezone text,
  p_start_at timestamptz, p_end_at timestamptz, p_rescheduled boolean,
  p_old_invitee_uri text, p_new_invitee_uri text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_status text := CASE WHEN p_event = 'invitee.canceled' THEN 'canceled' ELSE 'active' END;
BEGIN
  -- Low volume: one at a time, so the two halves of a reschedule cannot race.
  PERFORM pg_advisory_xact_lock(hashtext('outreach_calendly'));

  INSERT INTO public.outreach_webhook_receipts (event_type, resource_uri, occurred_at)
  VALUES (p_event, p_invitee_uri, p_occurred_at)
  ON CONFLICT (provider, event_type, resource_uri) DO NOTHING;
  IF NOT FOUND THEN RETURN 'duplicate'; END IF;

  IF EXISTS (SELECT 1 FROM public.outreach_bookings WHERE rescheduled_from_invitee_uri = p_invitee_uri) THEN
    v_status := 'canceled';
  END IF;

  INSERT INTO public.outreach_bookings AS b (
    invitee_uri, scheduled_event_uri, event_type_uri, event_kind, invitee_email_normalized,
    invitee_first_name, invitee_timezone, start_at, end_at, status,
    rescheduled_from_invitee_uri, rescheduled_to_invitee_uri)
  VALUES (
    p_invitee_uri, p_scheduled_event_uri, p_event_type_uri, p_event_kind, p_email,
    p_first_name, p_timezone, p_start_at, p_end_at, v_status,
    p_old_invitee_uri, CASE WHEN p_rescheduled THEN p_new_invitee_uri END)
  ON CONFLICT (invitee_uri) DO UPDATE SET
    status = CASE WHEN b.status = 'canceled' THEN 'canceled' ELSE EXCLUDED.status END,
    rescheduled_from_invitee_uri = coalesce(b.rescheduled_from_invitee_uri, EXCLUDED.rescheduled_from_invitee_uri),
    rescheduled_to_invitee_uri = coalesce(EXCLUDED.rescheduled_to_invitee_uri, b.rescheduled_to_invitee_uri),
    updated_at = now();

  IF p_event = 'invitee.created' AND p_old_invitee_uri IS NOT NULL THEN
    UPDATE public.outreach_bookings
       SET status = 'canceled', rescheduled_to_invitee_uri = p_invitee_uri, updated_at = now()
     WHERE invitee_uri = p_old_invitee_uri;
  END IF;
  RETURN 'recorded';
END $$;

-- Approved campaign files: private, served only to the server.
INSERT INTO storage.buckets (id, name, public) VALUES ('outreach-assets', 'outreach-assets', false)
ON CONFLICT (id) DO UPDATE SET public = false;

ALTER TABLE public.outreach_webhook_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outreach_bookings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.outreach_webhook_receipts, public.outreach_bookings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outreach_webhook_receipts, public.outreach_bookings TO service_role;
REVOKE ALL ON FUNCTION public.record_calendly_delivery(text, timestamptz, text, text, text, text, text, text, text, timestamptz, timestamptz, boolean, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_calendly_delivery(text, timestamptz, text, text, text, text, text, text, text, timestamptz, timestamptz, boolean, text, text) TO service_role;

COMMIT;

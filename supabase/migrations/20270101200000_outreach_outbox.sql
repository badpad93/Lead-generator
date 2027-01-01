-- Apex founder outreach, slice A3: the durable email outbox.
-- 1. outreach_settings (one row): no automatic email is sent while go_live_at
--    is unset, or if it was queued before go_live_at. hourly_send_cap limits
--    provider attempts per rolling hour.
-- 2. outreach_suppressions: addresses that never get campaign email.
-- 3. outreach_messages: one row per email, one recipient. idempotency_key is
--    unique and also sent to Resend. At most one welcome and one post-call
--    email per address unless the earlier one was cancelled or failed.
-- 4. claim / begin / finish: the worker's only way to move a row. Claims are
--    serialized, SKIP LOCKED and leased by token; an attempt with an unknown
--    outcome after the provider's key window goes to staff as 'uncertain'.
-- 5. Flag outreach.apex_enabled, seeded OFF: claim returns nothing and begin
--    refuses while it is off.
-- Service role only (RLS on, no policies, anon/authenticated revoked, no
-- delete or truncate). Re-runnable; adds new objects and one flag row only.

CREATE TABLE IF NOT EXISTS public.outreach_settings (
  id              boolean PRIMARY KEY DEFAULT true CHECK (id),
  go_live_at      timestamptz,
  hourly_send_cap integer NOT NULL DEFAULT 30 CHECK (hourly_send_cap BETWEEN 1 AND 500),
  updated_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at      timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.outreach_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.outreach_suppressions (
  email_normalized text PRIMARY KEY CHECK (
    email_normalized = lower(btrim(email_normalized))
    AND email_normalized ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[A-Za-z]{2,}$'),
  reason           text NOT NULL CHECK (reason IN ('unsubscribe', 'bounce', 'complaint', 'manual', 'historical_opt_out')),
  source           text NOT NULL CHECK (source ~ '^[a-z0-9_]{1,60}$'),
  created_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.outreach_messages (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key     text NOT NULL UNIQUE CHECK (
    idempotency_key ~ '^[A-Za-z0-9:_.-]+$' AND char_length(idempotency_key) BETWEEN 16 AND 256),
  template            text NOT NULL CHECK (template IN ('welcome', 'meeting_confirmed', 'post_intro')),
  template_version    text NOT NULL CHECK (template_version ~ '^apex\.[a-z_]{1,40}\.v[0-9]{1,4}$'),
  asset_versions      jsonb CHECK (asset_versions IS NULL OR jsonb_typeof(asset_versions) = 'object'),
  user_id             uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  lead_id             uuid REFERENCES public.sales_leads(id) ON DELETE SET NULL,
  booking_id          uuid,  -- foreign key added with the bookings table (Phase B)
  recipient_email     text NOT NULL CHECK (
    recipient_email = lower(btrim(recipient_email))
    AND recipient_email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[A-Za-z]{2,}$'),
  -- first name, meeting start and time zone only; never documents or notes
  render_input        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(render_input) = 'object'),
  unsubscribe_token   text NOT NULL UNIQUE
                        DEFAULT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
                        CHECK (unsubscribe_token ~ '^[0-9a-f]{64}$'),
  status              text NOT NULL DEFAULT 'queued' CHECK (status IN (
                        'queued', 'held', 'processing', 'retry', 'accepted', 'delivered', 'bounced', 'complained',
                        'failed', 'dead', 'uncertain', 'suppressed', 'cancelled', 'historical')),
  status_reason       text CHECK (status_reason IS NULL OR status_reason ~ '^[a-z0-9_]{1,64}$'),
  source              text NOT NULL CHECK (source IN ('automatic', 'staff', 'import')),
  due_at              timestamptz NOT NULL DEFAULT now(),
  send_before         timestamptz,
  attempts            integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  first_attempt_at    timestamptz,
  last_attempt_at     timestamptz,
  in_flight           boolean NOT NULL DEFAULT false,
  unconfirmed         boolean NOT NULL DEFAULT false,  -- an attempt ended with no definite answer
  lease_token         uuid,
  lease_until         timestamptz,
  provider_message_id text UNIQUE CHECK (provider_message_id IS NULL OR provider_message_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  last_error_code     text CHECK (last_error_code IS NULL OR last_error_code ~ '^[A-Za-z0-9_.:-]{1,64}$'),
  accepted_at         timestamptz,  -- for imported history: when the earlier tool sent it
  delivered_at        timestamptz,
  created_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT outreach_messages_lease_shape CHECK (
    (status = 'processing' AND lease_token IS NOT NULL AND lease_until IS NOT NULL)
    OR (status <> 'processing' AND lease_token IS NULL AND lease_until IS NULL AND NOT in_flight)),
  CONSTRAINT outreach_messages_attempt_shape CHECK ((attempts = 0) = (first_attempt_at IS NULL)),
  CONSTRAINT outreach_messages_accepted_shape CHECK (
    status NOT IN ('accepted', 'delivered', 'bounced', 'complained')
    OR (provider_message_id IS NOT NULL AND accepted_at IS NOT NULL)),
  CONSTRAINT outreach_messages_import_shape CHECK (
    (source = 'import') = (status = 'historical') AND (status <> 'historical' OR accepted_at IS NOT NULL)),
  CONSTRAINT outreach_messages_booking_shape CHECK (
    source = 'import' OR template <> 'meeting_confirmed' OR booking_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS outreach_messages_due_idx ON public.outreach_messages (due_at)
  WHERE status IN ('queued', 'held', 'retry');
CREATE INDEX IF NOT EXISTS outreach_messages_lease_idx ON public.outreach_messages (lease_until)
  WHERE status = 'processing';
CREATE INDEX IF NOT EXISTS outreach_messages_attempt_idx ON public.outreach_messages (last_attempt_at)
  WHERE last_attempt_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS outreach_messages_recipient_idx ON public.outreach_messages (recipient_email);
CREATE INDEX IF NOT EXISTS outreach_messages_lead_idx ON public.outreach_messages (lead_id) WHERE lead_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS outreach_messages_user_idx ON public.outreach_messages (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS outreach_messages_booking_idx ON public.outreach_messages (booking_id) WHERE booking_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS outreach_messages_one_intro_per_address ON public.outreach_messages (template, recipient_email)
  WHERE template IN ('welcome', 'post_intro') AND status NOT IN ('cancelled', 'failed', 'dead');

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['outreach_settings', 'outreach_suppressions', 'outreach_messages'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', t, r); END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO service_role', t); END IF;
  END LOOP;
END $$;

-- Claim up to p_limit due rows for one worker. Also tidies rows first: runs
-- out leases, expired send windows, suppressed addresses and automatic rows
-- queued before go-live. Does nothing while the flag is off.
CREATE OR REPLACE FUNCTION public.claim_outreach_messages(p_limit integer DEFAULT 10, p_lease_seconds integer DEFAULT 300)
RETURNS SETOF public.outreach_messages
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_go_live timestamptz;
  v_cap integer;
  v_take integer;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 OR p_lease_seconds IS NULL OR p_lease_seconds NOT BETWEEN 60 AND 900 THEN
    RAISE EXCEPTION 'outreach: invalid claim arguments' USING ERRCODE = '22023';
  END IF;
  IF NOT coalesce((SELECT enabled FROM public.platform_feature_flags WHERE key = 'outreach.apex_enabled'), false) THEN
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.claim_outreach_messages'));
  SELECT go_live_at, hourly_send_cap INTO v_go_live, v_cap FROM public.outreach_settings WHERE id;
  IF v_cap IS NULL THEN
    RETURN;  -- no settings row: fail closed
  END IF;

  -- A lease ran out: an attempt that was open has an unknown outcome.
  UPDATE public.outreach_messages SET
    unconfirmed = unconfirmed OR in_flight, in_flight = false, lease_token = NULL, lease_until = NULL, updated_at = now(),
    status = CASE WHEN first_attempt_at <= now() - interval '22 hours' THEN 'uncertain'
                  WHEN attempts > 0 THEN 'retry' ELSE 'queued' END,
    status_reason = CASE WHEN first_attempt_at <= now() - interval '22 hours' THEN 'lease_expired_after_key_window'
                         ELSE 'lease_expired' END,
    due_at = now()
  WHERE status = 'processing' AND lease_until < now();

  -- Never send late, or retry outside the provider's idempotency key window.
  UPDATE public.outreach_messages SET
    status = CASE WHEN attempts = 0 THEN 'cancelled' WHEN unconfirmed THEN 'uncertain' ELSE 'dead' END,
    status_reason = CASE WHEN send_before < now() THEN 'expired' ELSE 'retry_window_passed' END,
    updated_at = now()
  WHERE status IN ('queued', 'held', 'retry')
    AND (send_before < now() OR first_attempt_at <= now() - interval '22 hours');

  UPDATE public.outreach_messages m SET status = 'suppressed', status_reason = 'address_suppressed', updated_at = now()
  WHERE m.status IN ('queued', 'held', 'retry')
    AND EXISTS (SELECT 1 FROM public.outreach_suppressions s WHERE s.email_normalized = m.recipient_email);

  UPDATE public.outreach_messages SET
    status = CASE WHEN attempts = 0 THEN 'cancelled' WHEN unconfirmed THEN 'uncertain' ELSE 'dead' END,
    status_reason = 'before_go_live', updated_at = now()
  WHERE status IN ('queued', 'held', 'retry') AND source = 'automatic' AND v_go_live IS NOT NULL AND created_at < v_go_live;

  v_take := least(p_limit, v_cap - (SELECT count(*) FROM public.outreach_messages
                                    WHERE last_attempt_at > now() - interval '1 hour' OR status = 'processing')::integer);
  IF v_take < 1 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH picked AS (
    SELECT m.id FROM public.outreach_messages m
    WHERE m.status IN ('queued', 'held', 'retry') AND m.due_at <= now()
      AND (m.source <> 'automatic' OR v_go_live IS NOT NULL)
    ORDER BY m.due_at, m.created_at
    LIMIT v_take
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.outreach_messages m SET
    status = 'processing', lease_token = gen_random_uuid(),
    lease_until = now() + make_interval(secs => p_lease_seconds), updated_at = now()
  FROM picked WHERE m.id = picked.id
  RETURNING m.*;
END;
$$;

-- Called immediately before the provider request. False means: do not send
-- (lease lost, switched off, address suppressed, attempts or window used up).
CREATE OR REPLACE FUNCTION public.begin_outreach_attempt(p_id uuid, p_lease_token uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE ok boolean;
BEGIN
  IF NOT coalesce((SELECT enabled FROM public.platform_feature_flags WHERE key = 'outreach.apex_enabled'), false) THEN
    RETURN false;
  END IF;
  UPDATE public.outreach_messages m SET
    attempts = attempts + 1, first_attempt_at = coalesce(first_attempt_at, now()), last_attempt_at = now(),
    in_flight = true, updated_at = now()
  WHERE m.id = p_id AND m.status = 'processing' AND m.lease_token = p_lease_token AND m.lease_until > now()
    AND NOT m.in_flight AND m.attempts < 6
    AND (m.first_attempt_at IS NULL OR m.first_attempt_at > now() - interval '22 hours')
    AND (m.send_before IS NULL OR m.send_before > now())
    AND NOT EXISTS (SELECT 1 FROM public.outreach_suppressions s WHERE s.email_normalized = m.recipient_email)
  RETURNING true INTO ok;
  RETURN coalesce(ok, false);
END;
$$;

-- Records what happened. Outcomes after begin: accepted, failed, retry,
-- uncertain. Outcomes before begin: held, failed, cancelled, suppressed.
-- Returns the new status, or NULL when this worker no longer holds the row.
CREATE OR REPLACE FUNCTION public.finish_outreach_message(
  p_id uuid, p_lease_token uuid, p_outcome text,
  p_message_id text DEFAULT NULL, p_code text DEFAULT NULL, p_hold_seconds integer DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  m public.outreach_messages%ROWTYPE;
  v_code text := left(regexp_replace(lower(coalesce(p_code, '')), '[^a-z0-9_]', '_', 'g'), 64);
  v_status text;
  v_due timestamptz;
BEGIN
  SELECT * INTO m FROM public.outreach_messages
  WHERE id = p_id AND status = 'processing' AND lease_token = p_lease_token FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF (p_outcome IN ('accepted', 'retry', 'uncertain') AND NOT m.in_flight)
     OR (p_outcome IN ('held', 'cancelled', 'suppressed') AND m.in_flight)
     OR p_outcome NOT IN ('accepted', 'failed', 'retry', 'uncertain', 'held', 'cancelled', 'suppressed') THEN
    RAISE EXCEPTION 'outreach: outcome % not allowed here', p_outcome USING ERRCODE = '22023';
  END IF;
  IF p_outcome = 'accepted' AND (p_message_id IS NULL OR p_message_id !~ '^[A-Za-z0-9_-]{1,128}$') THEN
    RAISE EXCEPTION 'outreach: accepted needs the provider message id' USING ERRCODE = '22023';
  END IF;

  v_due := now() + make_interval(secs => least(300 * power(2, greatest(m.attempts - 1, 0))::integer, 7200));
  v_status := CASE p_outcome
    WHEN 'accepted' THEN 'accepted'
    WHEN 'failed' THEN 'failed'
    WHEN 'held' THEN 'held'
    WHEN 'cancelled' THEN 'cancelled'
    WHEN 'suppressed' THEN 'suppressed'
    ELSE CASE WHEN m.attempts >= 6 OR v_due >= m.first_attempt_at + interval '22 hours'
              THEN CASE WHEN m.unconfirmed OR p_outcome = 'uncertain' THEN 'uncertain' ELSE 'dead' END
              ELSE 'retry' END
  END;

  UPDATE public.outreach_messages SET
    status = v_status,
    status_reason = CASE
      WHEN v_status IN ('uncertain', 'dead') THEN 'retries_exhausted'
      WHEN v_status = 'retry' THEN CASE WHEN p_outcome = 'uncertain' THEN 'unconfirmed_retry' ELSE 'provider_retry' END
      WHEN v_status = 'failed' THEN CASE WHEN m.in_flight THEN 'provider_rejected' ELSE 'refused_before_send' END
      WHEN v_status = 'accepted' THEN NULL
      ELSE nullif(v_code, '') END,
    provider_message_id = CASE WHEN v_status = 'accepted' THEN p_message_id ELSE provider_message_id END,
    accepted_at = CASE WHEN v_status = 'accepted' THEN now() ELSE accepted_at END,
    last_error_code = CASE WHEN v_status = 'accepted' THEN NULL ELSE coalesce(nullif(v_code, ''), last_error_code) END,
    unconfirmed = unconfirmed OR p_outcome = 'uncertain',
    due_at = CASE WHEN v_status = 'retry' THEN v_due
                  WHEN v_status = 'held' THEN now() + make_interval(secs => least(greatest(coalesce(p_hold_seconds, 3600), 60), 86400))
                  ELSE due_at END,
    in_flight = false, lease_token = NULL, lease_until = NULL, updated_at = now()
  WHERE id = p_id;
  RETURN v_status;
END;
$$;

DO $$
DECLARE f text; r text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.claim_outreach_messages(integer, integer)',
                           'public.begin_outreach_attempt(uuid, uuid)',
                           'public.finish_outreach_message(uuid, uuid, text, text, text, integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', f, r); END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f); END IF;
  END LOOP;
END $$;

INSERT INTO public.platform_feature_flags (key, enabled, description)
VALUES ('outreach.apex_enabled', false,
        'Apex founder outreach email. Off = the worker claims nothing and no campaign email is sent. Also needs APEX_OUTREACH_ENABLED=true.')
ON CONFLICT (key) DO NOTHING;

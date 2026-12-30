-- S4-01E: no new standard customer account without name, phone and address.
--
-- 1. pending_registrations: the Step 1 contact details, held server-side and
--    referenced by an unguessable, httpOnly browser cookie. Only the SHA-256
--    of that cookie value is stored here. Never readable by anon or
--    authenticated users (RLS on, no policies, privileges revoked).
-- 2. auth_creation_grants: a one-time, short-lived permission the server
--    issues for ONE email immediately before it creates an account (after
--    it has stored the contact details, or for staff and guest checkout).
-- 3. hook_before_user_created: the Supabase Auth "Before User Created" hook.
--    A new auth user is allowed only when an unexpired, unused grant exists
--    for its email; the grant is consumed in the same statement. In
--    'observe' mode a missing grant is recorded and allowed; in 'enforce'
--    mode it is refused. The hook is switched on in the Supabase dashboard
--    (Authentication > Hooks) by the owner; this migration only creates it.
--    The decision never uses the IP address.
-- 4. auth_user_id_by_email: service-role lookup of an account by email
--    (the app previously scanned only the first page of listUsers()).
-- 5. cleanup_registration_records: removes expired references, grants and
--    old decision rows.
-- 6. crm_sync_leases / claim_crm_sync_lease: one CRM lead write per account
--    at a time, so a retried write can never create a second lead.
--
-- Safe to run more than once. Creates new objects only; changes no existing
-- table or row.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Pending registrations (Step 1)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pending_registrations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash      text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  first_name      text NOT NULL CHECK (char_length(btrim(first_name)) BETWEEN 1 AND 60),
  last_name       text NOT NULL CHECK (char_length(btrim(last_name)) BETWEEN 1 AND 60),
  phone           text NOT NULL CHECK (phone ~ '^\([2-9][0-9]{2}\) [2-9][0-9]{2}-[0-9]{4}$'),
  address         text NOT NULL CHECK (char_length(btrim(address)) BETWEEN 1 AND 200),
  city            text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 1 AND 100),
  state           text NOT NULL CHECK (state ~ '^[A-Z]{2}$'),
  zip             text NOT NULL CHECK (zip ~ '^[0-9]{5}(-[0-9]{4})?$'),
  role            text NOT NULL DEFAULT 'operator'
                    CHECK (role IN ('operator', 'locator', 'location_manager', 'customer')),
  intent          text CHECK (intent IS NULL OR char_length(intent) <= 60),
  next_path       text CHECK (next_path IS NULL OR (next_path LIKE '/%' AND char_length(next_path) <= 500)),
  sales_rep       text CHECK (sales_rep IS NULL OR char_length(sales_rep) <= 100),
  attribution     jsonb,
  storefront_slug text CHECK (storefront_slug IS NULL OR storefront_slug ~ '^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$'),
  network_hash    text CHECK (network_hash IS NULL OR network_hash ~ '^[0-9a-f]{64}$'),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  user_id         uuid,
  attempts        integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL DEFAULT now() + interval '60 minutes',
  completed_at    timestamptz,
  CONSTRAINT pending_registrations_completed_shape CHECK (
    (status = 'pending' AND completed_at IS NULL)
    OR (status = 'completed' AND completed_at IS NOT NULL AND user_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS pending_registrations_expires_idx ON public.pending_registrations (expires_at);
CREATE INDEX IF NOT EXISTS pending_registrations_network_idx ON public.pending_registrations (network_hash, created_at);

COMMENT ON TABLE public.pending_registrations IS
  'S4-01E: Step 1 contact details before an account exists. Service role only. Grants no access.';

-- ---------------------------------------------------------------------
-- 2. One-time account creation grants
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auth_creation_grants (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                    text NOT NULL CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  purpose                  text NOT NULL CHECK (purpose IN ('registration', 'guest_checkout', 'staff')),
  pending_registration_id  uuid REFERENCES public.pending_registrations (id) ON DELETE SET NULL,
  created_at               timestamptz NOT NULL DEFAULT now(),
  expires_at               timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
  consumed_at              timestamptz
);

CREATE INDEX IF NOT EXISTS auth_creation_grants_open_idx
  ON public.auth_creation_grants (email, created_at DESC) WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS auth_creation_grants_expires_idx ON public.auth_creation_grants (expires_at);

COMMENT ON TABLE public.auth_creation_grants IS
  'S4-01E: single-use permission for the Before User Created hook. Service role only.';

-- ---------------------------------------------------------------------
-- 3. Hook mode and decision log (no personal data)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auth_registration_settings (
  id          boolean PRIMARY KEY DEFAULT true CHECK (id),
  mode        text NOT NULL DEFAULT 'observe' CHECK (mode IN ('observe', 'enforce')),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.auth_registration_settings (id, mode) VALUES (true, 'observe')
  ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.auth_creation_events (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at     timestamptz NOT NULL DEFAULT now(),
  provider       text NOT NULL,
  decision       text NOT NULL CHECK (decision IN ('allowed', 'would_deny', 'denied')),
  reason         text NOT NULL CHECK (reason IN ('grant', 'no_grant', 'no_email', 'anonymous')),
  grant_purpose  text
);
CREATE INDEX IF NOT EXISTS auth_creation_events_created_idx ON public.auth_creation_events (created_at);

COMMENT ON TABLE public.auth_creation_events IS
  'S4-01E: Before User Created decisions (provider, decision, reason). No email, name or IP address.';

-- A short lease per account while its CRM lead is written or retried.
-- No personal data: the account id and when the lease ends.
CREATE TABLE IF NOT EXISTS public.crm_sync_leases (
  user_id        uuid PRIMARY KEY,
  claimed_until  timestamptz NOT NULL
);

COMMENT ON TABLE public.crm_sync_leases IS
  'S4-01E: one CRM lead write per account at a time (account id and lease end only).';

-- ---------------------------------------------------------------------
-- Lock all five tables to the service role.
-- ---------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pending_registrations', 'auth_creation_grants',
                           'auth_registration_settings', 'auth_creation_events',
                           'crm_sync_leases'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 4. The Before User Created hook
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.hook_before_user_created(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  u          jsonb := coalesce(event -> 'user', '{}'::jsonb);
  v_email    text  := lower(btrim(coalesce(u ->> 'email', '')));
  v_provider text  := left(coalesce(nullif(u -> 'app_metadata' ->> 'provider', ''), 'unknown'), 40);
  v_mode     text;
  v_grant    uuid;
  v_purpose  text;
  v_reason   text;
BEGIN
  SELECT s.mode INTO v_mode FROM public.auth_registration_settings s WHERE s.id;
  -- A missing settings row fails closed.
  v_mode := coalesce(v_mode, 'enforce');

  IF coalesce((u ->> 'is_anonymous')::boolean, false) THEN
    v_reason := 'anonymous';
  ELSIF v_email = '' THEN
    v_reason := 'no_email';
  ELSE
    UPDATE public.auth_creation_grants g
       SET consumed_at = now()
     WHERE g.id = (
             SELECT o.id FROM public.auth_creation_grants o
              WHERE o.email = v_email AND o.consumed_at IS NULL AND o.expires_at > now()
              ORDER BY o.created_at DESC
              LIMIT 1
              FOR UPDATE SKIP LOCKED)
    RETURNING g.id, g.purpose INTO v_grant, v_purpose;

    IF v_grant IS NOT NULL THEN
      INSERT INTO public.auth_creation_events (provider, decision, reason, grant_purpose)
        VALUES (v_provider, 'allowed', 'grant', v_purpose);
      RETURN '{}'::jsonb;
    END IF;
    v_reason := 'no_grant';
  END IF;

  IF v_mode = 'observe' THEN
    INSERT INTO public.auth_creation_events (provider, decision, reason)
      VALUES (v_provider, 'would_deny', v_reason);
    RETURN '{}'::jsonb;
  END IF;

  INSERT INTO public.auth_creation_events (provider, decision, reason)
    VALUES (v_provider, 'denied', v_reason);
  RETURN jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Registration required: please create your Vending Connector account from the sign-up page.'));
END;
$$;

COMMENT ON FUNCTION public.hook_before_user_created(jsonb) IS
  'S4-01E: Supabase Auth Before User Created hook. Allows a new user only with a server-issued grant.';

-- ---------------------------------------------------------------------
-- 5. Account lookup by email (service role only)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_user_id_by_email(p_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT u.id
    FROM auth.users u
   WHERE lower(u.email) = lower(btrim(p_email))
     AND u.deleted_at IS NULL
     AND coalesce(u.is_sso_user, false) = false
   ORDER BY u.created_at
   LIMIT 1
$$;

-- ---------------------------------------------------------------------
-- 6. Cleanup (service role; also callable from a scheduled job)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_registration_records()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.auth_creation_grants WHERE expires_at < now() - interval '1 day';
  DELETE FROM public.pending_registrations
   WHERE (status = 'pending' AND expires_at < now() - interval '1 day')
      OR (status = 'completed' AND completed_at < now() - interval '1 day');
  DELETE FROM public.auth_creation_events WHERE created_at < now() - interval '90 days';
  DELETE FROM public.crm_sync_leases WHERE claimed_until < now() - interval '1 day';
$$;

-- ---------------------------------------------------------------------
-- 7. CRM write lease (service role). True when the caller now holds the
--    account's lease: there was none, or the previous one had ended. One
--    statement, so two concurrent callers can never both get true.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_crm_sync_lease(p_user_id uuid, p_seconds integer DEFAULT 60)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  claimed boolean;
BEGIN
  IF p_user_id IS NULL OR p_seconds IS NULL OR p_seconds < 1 OR p_seconds > 600 THEN
    RETURN false;
  END IF;
  INSERT INTO public.crm_sync_leases AS l (user_id, claimed_until)
  VALUES (p_user_id, now() + make_interval(secs => p_seconds))
  ON CONFLICT (user_id) DO UPDATE SET claimed_until = EXCLUDED.claimed_until
    WHERE l.claimed_until < now()
  RETURNING true INTO claimed;
  RETURN coalesce(claimed, false);
END;
$$;

-- ---------------------------------------------------------------------
-- Function privileges. Supabase grants EXECUTE on new public functions to
-- anon/authenticated by default, so revoke explicitly.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  f text;
  r text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.hook_before_user_created(jsonb)',
                           'public.auth_user_id_by_email(text)',
                           'public.cleanup_registration_records()',
                           'public.claim_crm_sync_lease(uuid, integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role', 'supabase_auth_admin'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', f, r);
      END IF;
    END LOOP;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
    GRANT EXECUTE ON FUNCTION public.hook_before_user_created(jsonb) TO supabase_auth_admin;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.auth_user_id_by_email(text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.cleanup_registration_records() TO service_role;
    GRANT EXECUTE ON FUNCTION public.claim_crm_sync_lease(uuid, integer) TO service_role;
  END IF;
END $$;

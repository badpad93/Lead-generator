-- S4-01E: verify 20261230000000_s4_01e_mandatory_contact_registration.sql on a
-- THROWAWAY local Postgres with synthetic rows only. Never run against a real
-- project. The live Supabase Auth behaviour (the hook called by GoTrue itself)
-- is covered separately by supabase/tests/s4_01e_auth_hook/.
--
--   createdb s4e && psql -d s4e -f supabase/tests/s4_01e_registration_hook_harness.sql
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin NOLOGIN; END IF;
END $$;

-- production shape: auth.users exists; Supabase grants new public objects broadly by default
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY, email text, deleted_at timestamptz, is_sso_user boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now());
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
INSERT INTO auth.users (id, email) VALUES
  ('a0000000-0000-0000-0000-00000000000a', 'Existing@Example.test'),
  ('b0000000-0000-0000-0000-00000000000b', 'deleted@example.test');
UPDATE auth.users SET deleted_at = now() WHERE id = 'b0000000-0000-0000-0000-00000000000b';

-- apply twice: must be idempotent
\ir ../migrations/20261230000000_s4_01e_mandatory_contact_registration.sql
\ir ../migrations/20261230000000_s4_01e_mandatory_contact_registration.sql

CREATE FUNCTION pg_temp.expect_denied(result jsonb, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF result -> 'error' ->> 'http_code' IS DISTINCT FROM '403' THEN RAISE EXCEPTION '%: expected a 403 denial, got %', label, result; END IF;
END $$;
CREATE FUNCTION pg_temp.expect_allowed(result jsonb, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF result <> '{}'::jsonb THEN RAISE EXCEPTION '%: expected {}, got %', label, result; END IF;
END $$;
CREATE FUNCTION pg_temp.evt(email text, provider text DEFAULT 'email', anon boolean DEFAULT false) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('metadata', jsonb_build_object('name', 'before-user-created', 'ip_address', '203.0.113.7'),
    'user', jsonb_build_object('email', email, 'is_anonymous', anon,
      'app_metadata', jsonb_build_object('provider', provider, 'providers', jsonb_build_array(provider))))
$$;

-- R1. shape, RLS and privileges
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pending_registrations','auth_creation_grants','auth_registration_settings','auth_creation_events','crm_sync_leases'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = format('public.%I', t)::regclass) THEN RAISE EXCEPTION 'R1: RLS off on %', t; END IF;
    IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename = t) <> 0 THEN RAISE EXCEPTION 'R1: % has a policy', t; END IF;
    IF has_table_privilege('anon', format('public.%I', t), 'SELECT') OR has_table_privilege('authenticated', format('public.%I', t), 'SELECT')
       OR has_table_privilege('anon', format('public.%I', t), 'INSERT') OR has_table_privilege('authenticated', format('public.%I', t), 'UPDATE') THEN
      RAISE EXCEPTION 'R1: % is reachable by anon/authenticated', t; END IF;
    IF NOT has_table_privilege('service_role', format('public.%I', t), 'SELECT') THEN RAISE EXCEPTION 'R1: service_role cannot read %', t; END IF;
  END LOOP;
  IF has_function_privilege('anon', 'public.hook_before_user_created(jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.hook_before_user_created(jsonb)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.hook_before_user_created(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'R1: hook callable outside Supabase Auth'; END IF;
  IF NOT has_function_privilege('supabase_auth_admin', 'public.hook_before_user_created(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'R1: supabase_auth_admin cannot run the hook'; END IF;
  IF has_function_privilege('anon', 'public.auth_user_id_by_email(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.auth_user_id_by_email(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.cleanup_registration_records()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.claim_crm_sync_lease(uuid, integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.claim_crm_sync_lease(uuid, integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'R1: lookup/cleanup/lease callable by end users'; END IF;
  IF NOT has_function_privilege('service_role', 'public.claim_crm_sync_lease(uuid, integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'R1: service_role cannot claim a CRM lease'; END IF;
  IF (SELECT mode FROM public.auth_registration_settings) <> 'observe' THEN RAISE EXCEPTION 'R1: default mode is not observe'; END IF;
END $$;

-- R2. end users cannot read or write pending registrations (even with RLS bypass attempts)
SET ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM public.pending_registrations; RAISE EXCEPTION 'R2: anon read pending_registrations';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.auth_user_id_by_email('existing@example.test'); RAISE EXCEPTION 'R2: anon looked up an account';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.hook_before_user_created('{}'::jsonb); RAISE EXCEPTION 'R2: anon ran the hook';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE authenticated;
DO $$ BEGIN
  BEGIN INSERT INTO public.auth_creation_grants (email, purpose) VALUES ('mine@example.test', 'registration');
    RAISE EXCEPTION 'R2: authenticated issued itself a grant';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.auth_registration_settings SET mode = 'observe'; RAISE EXCEPTION 'R2: authenticated changed the mode';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- R3. row constraints reject malformed contact details
SET ROLE service_role;
DO $$
DECLARE ok_hash text := repeat('a', 64);
BEGIN
  INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip)
    VALUES (ok_hash, 'José', 'Núñez-O''Brien', '(512) 555-0142', '1 Synthetic Way', 'Austin', 'TX', '78701');
  BEGIN INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip)
    VALUES (repeat('b', 64), 'A', 'B', '512-555-0142', '1 Way', 'Austin', 'TX', '78701');
    RAISE EXCEPTION 'R3: unnormalized phone accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip)
    VALUES (repeat('c', 64), 'A', 'B', '(112) 555-0142', '1 Way', 'Austin', 'TX', '78701');
    RAISE EXCEPTION 'R3: invalid area code accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip)
    VALUES (repeat('d', 64), 'A', 'B', '(512) 555-0142', '   ', 'Austin', 'TX', '78701');
    RAISE EXCEPTION 'R3: blank street accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip)
    VALUES (repeat('e', 64), 'A', 'B', '(512) 555-0142', '1 Way', 'Austin', 'Texas', '78701');
    RAISE EXCEPTION 'R3: unnormalized state accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip)
    VALUES (repeat('f', 64), 'A', 'B', '(512) 555-0142', '1 Way', 'Austin', 'TX', '7870');
    RAISE EXCEPTION 'R3: 4-digit ZIP accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip, next_path)
    VALUES (repeat('0', 64), 'A', 'B', '(512) 555-0142', '1 Way', 'Austin', 'TX', '78701', 'https://evil.example');
    RAISE EXCEPTION 'R3: external destination accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE public.pending_registrations SET status = 'completed' WHERE token_hash = ok_hash;
    RAISE EXCEPTION 'R3: completed without an account';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip)
    VALUES (ok_hash, 'A', 'B', '(512) 555-0142', '1 Way', 'Austin', 'TX', '78701');
    RAISE EXCEPTION 'R3: duplicate reference accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN INSERT INTO public.auth_creation_grants (email, purpose) VALUES ('Mixed@Example.test', 'registration');
    RAISE EXCEPTION 'R3: non-normalized grant email accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.auth_creation_grants (email, purpose) VALUES ('x@example.test', 'admin');
    RAISE EXCEPTION 'R3: unknown grant purpose accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;

-- R4. lookup by email: case-insensitive, ignores deleted accounts
DO $$ BEGIN
  IF public.auth_user_id_by_email('  existing@EXAMPLE.test ') IS DISTINCT FROM 'a0000000-0000-0000-0000-00000000000a' THEN
    RAISE EXCEPTION 'R4: lookup missed the account'; END IF;
  IF public.auth_user_id_by_email('deleted@example.test') IS NOT NULL THEN RAISE EXCEPTION 'R4: deleted account returned'; END IF;
  IF public.auth_user_id_by_email('nobody@example.test') IS NOT NULL THEN RAISE EXCEPTION 'R4: phantom account'; END IF;
END $$;

-- R5. observe mode: no grant is recorded and allowed; a grant is consumed once
DO $$
DECLARE before_count int;
BEGIN
  PERFORM pg_temp.expect_allowed(public.hook_before_user_created(pg_temp.evt('nogrant@example.test', 'google')), 'R5 observe');
  IF NOT EXISTS (SELECT 1 FROM public.auth_creation_events WHERE decision='would_deny' AND reason='no_grant' AND provider='google') THEN
    RAISE EXCEPTION 'R5: observe decision not recorded'; END IF;
  INSERT INTO public.auth_creation_grants (email, purpose) VALUES ('granted@example.test', 'registration');
  PERFORM pg_temp.expect_allowed(public.hook_before_user_created(pg_temp.evt('GRANTED@example.test')), 'R5 grant');
  IF EXISTS (SELECT 1 FROM public.auth_creation_grants WHERE email='granted@example.test' AND consumed_at IS NULL) THEN
    RAISE EXCEPTION 'R5: grant not consumed'; END IF;
  before_count := (SELECT count(*) FROM public.auth_creation_events WHERE decision='allowed');
  IF before_count <> 1 THEN RAISE EXCEPTION 'R5: expected one allowed decision, got %', before_count; END IF;
END $$;

-- R6. enforce mode: denies without a grant, with an expired grant, a reused grant,
--     another email's grant, anonymous and email-less users; IP address is ignored
UPDATE public.auth_registration_settings SET mode = 'enforce', updated_at = now();
DO $$ BEGIN
  PERFORM pg_temp.expect_denied(public.hook_before_user_created(pg_temp.evt('nogrant@example.test', 'google')), 'R6 no grant');
  PERFORM pg_temp.expect_denied(public.hook_before_user_created(pg_temp.evt('granted@example.test')), 'R6 reused grant');
  INSERT INTO public.auth_creation_grants (email, purpose, expires_at) VALUES ('late@example.test', 'registration', now() - interval '1 second');
  PERFORM pg_temp.expect_denied(public.hook_before_user_created(pg_temp.evt('late@example.test')), 'R6 expired grant');
  INSERT INTO public.auth_creation_grants (email, purpose) VALUES ('someone@example.test', 'registration');
  PERFORM pg_temp.expect_denied(public.hook_before_user_created(pg_temp.evt('other@example.test', 'azure')), 'R6 other email');
  PERFORM pg_temp.expect_denied(public.hook_before_user_created(pg_temp.evt('someone@example.test', 'email', true)), 'R6 anonymous');
  PERFORM pg_temp.expect_denied(public.hook_before_user_created(pg_temp.evt('')), 'R6 no email');
  PERFORM pg_temp.expect_denied(public.hook_before_user_created('{}'::jsonb), 'R6 empty event');
  -- the untouched grant still works exactly once
  PERFORM pg_temp.expect_allowed(public.hook_before_user_created(pg_temp.evt('someone@example.test')), 'R6 valid grant');
  PERFORM pg_temp.expect_denied(public.hook_before_user_created(pg_temp.evt('someone@example.test')), 'R6 second use');
  IF (SELECT count(*) FROM public.auth_creation_events WHERE decision='denied') < 7 THEN RAISE EXCEPTION 'R6: denials not recorded'; END IF;
  IF EXISTS (SELECT 1 FROM public.auth_creation_events WHERE provider LIKE '%@%' OR reason LIKE '%@%') THEN
    RAISE EXCEPTION 'R6: personal data in the decision log'; END IF;
END $$;

-- R7. a missing settings row fails closed
DELETE FROM public.auth_registration_settings;
DO $$ BEGIN
  PERFORM pg_temp.expect_denied(public.hook_before_user_created(pg_temp.evt('nogrant@example.test')), 'R7 fail closed');
END $$;
INSERT INTO public.auth_registration_settings (id, mode) VALUES (true, 'observe');

-- R8. cleanup removes expired and completed references, keeps live ones
DO $$ BEGIN
  INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip, expires_at, created_at)
    VALUES (repeat('1', 64), 'Old', 'Ref', '(512) 555-0142', '1 Way', 'Austin', 'TX', '78701', now() - interval '2 days', now() - interval '2 days');
  INSERT INTO public.pending_registrations (token_hash, first_name, last_name, phone, address, city, state, zip, status, user_id, completed_at)
    VALUES (repeat('2', 64), 'Done', 'Ref', '(512) 555-0142', '1 Way', 'Austin', 'TX', '78701', 'completed',
            'a0000000-0000-0000-0000-00000000000a', now() - interval '2 days');
  INSERT INTO public.auth_creation_grants (email, purpose, expires_at, created_at)
    VALUES ('stale@example.test', 'registration', now() - interval '2 days', now() - interval '2 days');
  PERFORM public.cleanup_registration_records();
  IF EXISTS (SELECT 1 FROM public.pending_registrations WHERE token_hash IN (repeat('1', 64), repeat('2', 64))) THEN
    RAISE EXCEPTION 'R8: stale references kept'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pending_registrations WHERE token_hash = repeat('a', 64)) THEN RAISE EXCEPTION 'R8: live reference removed'; END IF;
  IF EXISTS (SELECT 1 FROM public.auth_creation_grants WHERE email = 'stale@example.test') THEN RAISE EXCEPTION 'R8: stale grant kept'; END IF;
END $$;

-- R9. CRM write lease: one holder at a time; an ended lease can be taken over
DO $$
DECLARE u uuid := 'c0000000-0000-0000-0000-00000000000c';
BEGIN
  IF NOT public.claim_crm_sync_lease(u, 60) THEN RAISE EXCEPTION 'R9: first claim refused'; END IF;
  IF public.claim_crm_sync_lease(u, 60) THEN RAISE EXCEPTION 'R9: second concurrent claim granted'; END IF;
  UPDATE public.crm_sync_leases SET claimed_until = now() - interval '1 second' WHERE user_id = u;
  IF NOT public.claim_crm_sync_lease(u, 60) THEN RAISE EXCEPTION 'R9: ended lease not reclaimable'; END IF;
  DELETE FROM public.crm_sync_leases WHERE user_id = u;
  IF NOT public.claim_crm_sync_lease(u, 60) THEN RAISE EXCEPTION 'R9: released lease not reclaimable'; END IF;
  IF public.claim_crm_sync_lease(NULL, 60) OR public.claim_crm_sync_lease(u, 0) OR public.claim_crm_sync_lease(u, 601) THEN
    RAISE EXCEPTION 'R9: invalid claim accepted'; END IF;
  UPDATE public.crm_sync_leases SET claimed_until = now() - interval '2 days' WHERE user_id = u;
  PERFORM public.cleanup_registration_records();
  IF EXISTS (SELECT 1 FROM public.crm_sync_leases WHERE user_id = u) THEN RAISE EXCEPTION 'R9: stale lease kept'; END IF;
END $$;
SET ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.claim_crm_sync_lease('c0000000-0000-0000-0000-00000000000d', 60); RAISE EXCEPTION 'R9: authenticated claimed a lease';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SELECT 'S4-01E registration hook harness: all checks passed' AS result;

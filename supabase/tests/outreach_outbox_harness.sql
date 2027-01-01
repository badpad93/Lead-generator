-- Outreach A3: verify the outbox migration on a THROWAWAY local Postgres with
-- synthetic rows only (scripts/outreach/verify-outbox-migration.sh).
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
-- production shape: Supabase grants new public objects to every API role by default
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text);
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS public.sales_leads (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.platform_feature_flags (key text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false, description text);

\ir ../migrations/20270101200000_outreach_outbox.sql
\ir ../migrations/20270101200000_outreach_outbox.sql

-- O1. privileges, RLS, seeds
DO $$
DECLARE t text; f text;
BEGIN
  FOREACH t IN ARRAY ARRAY['outreach_settings','outreach_suppressions','outreach_messages'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = format('public.%I', t)::regclass) THEN RAISE EXCEPTION 'O1: RLS off on %', t; END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t) THEN RAISE EXCEPTION 'O1: % has a policy', t; END IF;
    IF has_table_privilege('anon', format('public.%I', t), 'SELECT,INSERT,UPDATE,DELETE')
       OR has_table_privilege('authenticated', format('public.%I', t), 'SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'O1: % reachable by anon/authenticated', t; END IF;
    IF NOT has_table_privilege('service_role', format('public.%I', t), 'SELECT') OR NOT has_table_privilege('service_role', format('public.%I', t), 'UPDATE')
       OR has_table_privilege('service_role', format('public.%I', t), 'DELETE') OR has_table_privilege('service_role', format('public.%I', t), 'TRUNCATE') THEN
      RAISE EXCEPTION 'O1: service_role privileges wrong on %', t; END IF;
  END LOOP;
  FOREACH f IN ARRAY ARRAY['public.claim_outreach_messages(integer,integer)','public.begin_outreach_attempt(uuid,uuid)',
                           'public.finish_outreach_message(uuid,uuid,text,text,text,integer)'] LOOP
    IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE') OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
      RAISE EXCEPTION 'O1: execute privileges wrong on %', f; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = f::regprocedure AND NOT prosecdef AND proconfig @> ARRAY['search_path=""']) THEN
      RAISE EXCEPTION 'O1: % must be SECURITY INVOKER with an empty search_path', f; END IF;
  END LOOP;
  IF (SELECT enabled FROM public.platform_feature_flags WHERE key='outreach.apex_enabled') IS DISTINCT FROM false THEN RAISE EXCEPTION 'O1: flag not seeded off'; END IF;
  IF (SELECT count(*) FROM public.outreach_settings) <> 1 OR (SELECT go_live_at FROM public.outreach_settings) IS NOT NULL THEN RAISE EXCEPTION 'O1: settings seed'; END IF;
END $$;

SET ROLE service_role;  -- below runs as the service role, the app's only caller
CREATE FUNCTION pg_temp.mk(k text, tpl text, email text, src text DEFAULT 'staff', booking uuid DEFAULT NULL) RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.outreach_messages (idempotency_key, template, template_version, recipient_email, source, booking_id)
  VALUES (k, tpl, 'apex.' || tpl || '.v1', email, src, booking) RETURNING id $$;
CREATE FUNCTION pg_temp.rejects(stmt text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN RETURN; END; RAISE EXCEPTION '%: expected an error', label; END $$;
CREATE FUNCTION pg_temp.st(i uuid) RETURNS text LANGUAGE sql AS $$ SELECT status || ':' || coalesce(status_reason, '-') FROM public.outreach_messages WHERE id = i $$;

-- O2. integrity rules
DO $$
BEGIN
  PERFORM pg_temp.mk('apex:welcome:v1:user:one', 'welcome', 'one@example.test');
  PERFORM pg_temp.rejects($s$SELECT pg_temp.mk('apex:welcome:v1:user:one', 'welcome', 'two@example.test')$s$, 'O2 duplicate key');
  PERFORM pg_temp.rejects($s$SELECT pg_temp.mk('apex:welcome:v1:user:dup', 'welcome', 'one@example.test')$s$, 'O2 second welcome to one address');
  PERFORM pg_temp.rejects($s$SELECT pg_temp.mk('apex:welcome:v1:user:up', 'welcome', 'Up@Example.test')$s$, 'O2 uppercase address');
  PERFORM pg_temp.rejects($s$SELECT pg_temp.mk('apex:welcome:v1:user:two', 'welcome', 'a@example.test, b@example.test')$s$, 'O2 two recipients');
  PERFORM pg_temp.rejects($s$SELECT pg_temp.mk('short', 'welcome', 'k@example.test')$s$, 'O2 short key');
  PERFORM pg_temp.rejects($s$SELECT pg_temp.mk('apex:meeting:v1:no-booking', 'meeting_confirmed', 'm@example.test')$s$, 'O2 confirmation without booking');
  PERFORM pg_temp.rejects($s$SELECT pg_temp.mk('apex:welcome:v1:import:x', 'welcome', 'imp@example.test', 'import')$s$, 'O2 import must be historical');
  PERFORM pg_temp.rejects($s$UPDATE public.outreach_messages SET status = 'processing' WHERE idempotency_key = 'apex:welcome:v1:user:one'$s$, 'O2 processing without lease');
  PERFORM pg_temp.rejects($s$UPDATE public.outreach_messages SET status = 'accepted' WHERE idempotency_key = 'apex:welcome:v1:user:one'$s$, 'O2 accepted without message id');
  INSERT INTO public.outreach_messages (idempotency_key, template, template_version, recipient_email, source, status, accepted_at)
  VALUES ('apex:welcome:v1:import:hist', 'welcome', 'apex.welcome.v1', 'hist@example.test', 'import', 'historical', now() - interval '30 days');
  PERFORM pg_temp.rejects($s$SELECT pg_temp.mk('apex:welcome:v1:user:hist', 'welcome', 'hist@example.test', 'automatic')$s$, 'O2 welcome after imported history');
  PERFORM pg_temp.rejects('DELETE FROM public.outreach_messages', 'O2 service role delete');
  PERFORM pg_temp.rejects('TRUNCATE public.outreach_messages', 'O2 service role truncate');
END $$;

-- O3. switched off: nothing is claimed or begun
DO $$
BEGIN
  IF (SELECT count(*) FROM public.claim_outreach_messages(10, 300)) <> 0 THEN RAISE EXCEPTION 'O3: claimed while off'; END IF;
  UPDATE public.platform_feature_flags SET enabled = true WHERE key = 'outreach.apex_enabled';
END $$;

-- O4. go-live: automatic rows wait while unset; rows queued before it are never sent
DO $$
DECLARE a uuid := pg_temp.mk('apex:welcome:v1:user:auto-early', 'welcome', 'early@example.test', 'automatic');
        s uuid := pg_temp.mk('apex:welcome:v1:user:staff-one', 'welcome', 'staffone@example.test');
BEGIN
  PERFORM public.claim_outreach_messages(50, 300);
  IF pg_temp.st(a) <> 'queued:-' OR pg_temp.st(s) <> 'processing:-' THEN RAISE EXCEPTION 'O4: before go-live automatic %, staff %', pg_temp.st(a), pg_temp.st(s); END IF;
  UPDATE public.outreach_messages SET status = 'queued', lease_token = NULL, lease_until = NULL WHERE status = 'processing';
  UPDATE public.outreach_messages SET created_at = now() - interval '1 minute' WHERE id = a;
  UPDATE public.outreach_settings SET go_live_at = now();
  PERFORM public.claim_outreach_messages(50, 300);
  IF pg_temp.st(a) <> 'cancelled:before_go_live' THEN RAISE EXCEPTION 'O4: early automatic row is %', pg_temp.st(a); END IF;
  UPDATE public.outreach_messages SET status = 'cancelled', status_reason = 'harness', lease_token = NULL, lease_until = NULL WHERE status IN ('queued','processing');
END $$;

-- O5. lease token, begin once, accepted needs the provider id, a lost lease cannot finish
DO $$
DECLARE i uuid := pg_temp.mk('apex:welcome:v1:user:lease', 'welcome', 'lease@example.test'); tok uuid; other uuid := gen_random_uuid();
BEGIN
  SELECT lease_token INTO tok FROM public.claim_outreach_messages(10, 300) WHERE id = i;
  IF tok IS NULL THEN RAISE EXCEPTION 'O5: not claimed'; END IF;
  IF (SELECT count(*) FROM public.claim_outreach_messages(10, 300) WHERE id = i) <> 0 THEN RAISE EXCEPTION 'O5: claimed twice'; END IF;
  IF public.begin_outreach_attempt(i, other) THEN RAISE EXCEPTION 'O5: begin with a wrong token'; END IF;
  IF NOT public.begin_outreach_attempt(i, tok) THEN RAISE EXCEPTION 'O5: begin refused'; END IF;
  IF public.begin_outreach_attempt(i, tok) THEN RAISE EXCEPTION 'O5: begin twice'; END IF;
  PERFORM pg_temp.rejects(format('SELECT public.finish_outreach_message(%L, %L, %L)', i, tok, 'accepted'), 'O5 accepted without id');
  PERFORM pg_temp.rejects(format('SELECT public.finish_outreach_message(%L, %L, %L)', i, tok, 'held'), 'O5 held after begin');
  IF public.finish_outreach_message(i, other, 'accepted', 'msg_other') IS NOT NULL THEN RAISE EXCEPTION 'O5: finished with a wrong token'; END IF;
  IF public.finish_outreach_message(i, tok, 'accepted', 'msg_harness_1') <> 'accepted' THEN RAISE EXCEPTION 'O5: not accepted'; END IF;
  IF public.finish_outreach_message(i, tok, 'failed') IS NOT NULL THEN RAISE EXCEPTION 'O5: finished after release'; END IF;
  IF (SELECT provider_message_id FROM public.outreach_messages WHERE id = i) <> 'msg_harness_1' THEN RAISE EXCEPTION 'O5: message id not kept'; END IF;
END $$;

-- O6. backoff, then dead-letter after six attempts; an unconfirmed attempt ends uncertain
DO $$
DECLARE i uuid; tok uuid; n int; r text; k text;
BEGIN
  FOREACH k IN ARRAY ARRAY['retry', 'uncertain'] LOOP
    i := pg_temp.mk('apex:post_intro:v1:lead:' || k || '-x', 'post_intro', k || '@example.test');
    FOR n IN 1..6 LOOP
      UPDATE public.outreach_messages SET due_at = now() - interval '1 second' WHERE id = i;
      SELECT lease_token INTO tok FROM public.claim_outreach_messages(10, 300) WHERE id = i;
      IF tok IS NULL OR NOT public.begin_outreach_attempt(i, tok) THEN RAISE EXCEPTION 'O6 %: attempt % not started', k, n; END IF;
      r := public.finish_outreach_message(i, tok, k, NULL, 'rate_limit_exceeded');
      IF n < 6 AND (r <> 'retry' OR (SELECT due_at FROM public.outreach_messages WHERE id = i) <> now() + make_interval(secs => 300 * power(2, n - 1)::int)) THEN
        RAISE EXCEPTION 'O6 %: attempt % gave % / wrong backoff', k, n, r; END IF;
    END LOOP;
    IF pg_temp.st(i) <> (CASE k WHEN 'retry' THEN 'dead:retries_exhausted' ELSE 'uncertain:retries_exhausted' END) THEN
      RAISE EXCEPTION 'O6 %: ended %', k, pg_temp.st(i); END IF;
  END LOOP;
END $$;

-- O6b. begin refuses on its own once attempts or the key window are used up
DO $$
DECLARE i uuid := pg_temp.mk('apex:welcome:v1:user:guard', 'welcome', 'guard@example.test'); tok uuid := gen_random_uuid();
BEGIN
  UPDATE public.outreach_messages SET status = 'processing', lease_token = tok, lease_until = now() + interval '5 minutes',
    attempts = 6, first_attempt_at = now() - interval '1 hour' WHERE id = i;
  IF public.begin_outreach_attempt(i, tok) THEN RAISE EXCEPTION 'O6b: seventh attempt begun'; END IF;
  UPDATE public.outreach_messages SET attempts = 1, first_attempt_at = now() - interval '23 hours' WHERE id = i;
  IF public.begin_outreach_attempt(i, tok) THEN RAISE EXCEPTION 'O6b: attempt begun outside the key window'; END IF;
  PERFORM public.finish_outreach_message(i, tok, 'cancelled', NULL, 'harness');
END $$;

-- O7. a lease runs out mid-attempt: inside the key window it retries as unconfirmed; after it, staff decide
DO $$
DECLARE i uuid := pg_temp.mk('apex:meeting_confirmed:v1:invitee:lapse', 'meeting_confirmed', 'lapse@example.test', 'staff', gen_random_uuid());
        j uuid := pg_temp.mk('apex:meeting_confirmed:v1:invitee:late', 'meeting_confirmed', 'late@example.test', 'staff', gen_random_uuid());
        tok uuid;
BEGIN
  FOR tok IN SELECT lease_token FROM public.claim_outreach_messages(10, 300) WHERE id IN (i, j) LOOP NULL; END LOOP;
  PERFORM public.begin_outreach_attempt(id, lease_token) FROM public.outreach_messages WHERE id IN (i, j);
  UPDATE public.outreach_messages SET lease_until = now() - interval '1 second' WHERE id IN (i, j);
  UPDATE public.outreach_messages SET first_attempt_at = now() - interval '23 hours' WHERE id = j;
  SELECT lease_token INTO tok FROM public.claim_outreach_messages(10, 300) WHERE id = i;
  IF tok IS NULL OR NOT (SELECT unconfirmed FROM public.outreach_messages WHERE id = i) THEN RAISE EXCEPTION 'O7: lapsed attempt not retried as unconfirmed'; END IF;
  IF pg_temp.st(j) <> 'uncertain:lease_expired_after_key_window' THEN RAISE EXCEPTION 'O7: late lapse is %', pg_temp.st(j); END IF;
  PERFORM public.finish_outreach_message(i, tok, 'cancelled', NULL, 'booking_canceled');
END $$;

-- O8. expired send window, suppressed address, held files, hourly cap
DO $$
DECLARE e uuid := pg_temp.mk('apex:welcome:v1:user:expired', 'welcome', 'expired@example.test');
        s uuid := pg_temp.mk('apex:welcome:v1:user:suppressed', 'welcome', 'gone@example.test');
        h uuid := pg_temp.mk('apex:welcome:v1:user:held', 'welcome', 'held@example.test');
        tok uuid; used int;
BEGIN
  UPDATE public.outreach_messages SET send_before = now() - interval '1 second' WHERE id = e;
  INSERT INTO public.outreach_suppressions (email_normalized, reason, source) VALUES ('gone@example.test', 'unsubscribe', 'harness');
  SELECT lease_token INTO tok FROM public.claim_outreach_messages(10, 300) WHERE id = h;
  IF pg_temp.st(e) <> 'cancelled:expired' OR pg_temp.st(s) <> 'suppressed:address_suppressed' THEN RAISE EXCEPTION 'O8: % / %', pg_temp.st(e), pg_temp.st(s); END IF;
  IF public.finish_outreach_message(h, tok, 'held', NULL, 'assets_not_pinned') <> 'held' THEN RAISE EXCEPTION 'O8: not held'; END IF;
  IF (SELECT attempts FROM public.outreach_messages WHERE id = h) <> 0
     OR (SELECT due_at FROM public.outreach_messages WHERE id = h) <> now() + interval '1 hour' THEN RAISE EXCEPTION 'O8: held wrong'; END IF;
  UPDATE public.outreach_messages SET status = 'cancelled' WHERE id = h;
  SELECT count(*) INTO used FROM public.outreach_messages WHERE last_attempt_at > now() - interval '1 hour' OR status = 'processing';
  UPDATE public.outreach_settings SET hourly_send_cap = used + 2;  -- attempts earlier this hour count
  PERFORM pg_temp.mk('apex:welcome:v1:user:cap' || g, 'welcome', 'cap' || g || '@example.test') FROM generate_series(1, 5) g;
  IF (SELECT count(*) FROM public.claim_outreach_messages(50, 300)) <> 2 THEN RAISE EXCEPTION 'O8: hourly cap not applied'; END IF;
  IF (SELECT count(*) FROM public.claim_outreach_messages(50, 300)) <> 0 THEN RAISE EXCEPTION 'O8: cap exceeded on a second claim'; END IF;
  UPDATE public.outreach_settings SET hourly_send_cap = 500;
  UPDATE public.outreach_messages SET status = 'cancelled', status_reason = 'harness', lease_token = NULL, lease_until = NULL WHERE status IN ('queued', 'processing');
  UPDATE public.platform_feature_flags SET enabled = false WHERE key = 'outreach.apex_enabled';
  IF public.begin_outreach_attempt(gen_random_uuid(), gen_random_uuid()) THEN RAISE EXCEPTION 'O8: begin while off'; END IF;
END $$;
RESET ROLE;

-- O9. the browser roles cannot reach anything
SET ROLE authenticated;
DO $$ BEGIN PERFORM pg_temp.rejects('SELECT count(*) FROM public.outreach_messages', 'O9 authenticated read');
  PERFORM pg_temp.rejects('SELECT * FROM public.claim_outreach_messages(1, 60)', 'O9 authenticated claim');
  PERFORM pg_temp.rejects($s$INSERT INTO public.outreach_suppressions VALUES ('x@example.test', 'manual', 'harness')$s$, 'O9 authenticated write');
END $$;
RESET ROLE;
\echo 'outreach outbox harness: all checks passed'

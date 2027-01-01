-- Verifies 20270102000000_outreach_calendly_bookings.sql on a THROWAWAY local
-- Postgres with synthetic rows. Run: scripts/outreach/verify-calendly-migration.sh
\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false);

\ir ../migrations/20270102000000_outreach_calendly_bookings.sql
\ir ../migrations/20270102000000_outreach_calendly_bookings.sql

CREATE FUNCTION public.t_send(ev text, inv text, old_inv text DEFAULT NULL, new_inv text DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT public.record_calendly_delivery(ev, now(), inv, 'evt-' || inv, 'type', 'either', 'synthetic@example.test', 'Sam', 'America/New_York',
    '2027-03-15T14:00Z', '2027-03-15T14:30Z', new_inv IS NOT NULL, old_inv, new_inv) $$;
CREATE FUNCTION public.t_expect(inv text, want text, label text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE got text;
BEGIN
  SELECT status INTO got FROM public.outreach_bookings WHERE invitee_uri = inv;
  IF got IS DISTINCT FROM want THEN RAISE EXCEPTION '%: % is %, wanted %', label, inv, got, want; END IF;
END $$;

DO $$
DECLARE t text; f regprocedure := 'public.record_calendly_delivery(text, timestamptz, text, text, text, text, text, text, text, timestamptz, timestamptz, boolean, text, text)'::regprocedure;
BEGIN
  FOREACH t IN ARRAY ARRAY['public.outreach_webhook_receipts', 'public.outreach_bookings'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = t::regclass) THEN RAISE EXCEPTION 'RLS off on %', t; END IF;
    IF has_table_privilege('anon', t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') OR has_table_privilege('authenticated', t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') THEN
      RAISE EXCEPTION '% reachable by customers', t; END IF;
  END LOOP;
  IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE') THEN RAISE EXCEPTION 'function reachable by customers'; END IF;
  IF (SELECT public FROM storage.buckets WHERE id = 'outreach-assets') THEN RAISE EXCEPTION 'asset bucket is public'; END IF;
END $$;

SET ROLE service_role;
DO $$
DECLARE i int; o int; steps text[][]; perm int[];
BEGIN
  -- replay
  IF t_send('invitee.created', 'r1') <> 'recorded' OR t_send('invitee.created', 'r1') <> 'duplicate' THEN RAISE EXCEPTION 'replay not deduplicated'; END IF;
  PERFORM t_expect('r1', 'active', 'booked');
  PERFORM t_send('invitee.canceled', 'r1'); PERFORM t_expect('r1', 'canceled', 'plain cancel');
  PERFORM t_send('invitee.created', 'r1'); PERFORM t_expect('r1', 'canceled', 'replayed create after cancel');
  -- cancel arrives before its create
  PERFORM t_send('invitee.canceled', 'r2'); PERFORM t_send('invitee.created', 'r2'); PERFORM t_expect('r2', 'canceled', 'cancel first');

  -- A rescheduled to B, B rescheduled to C: all 120 delivery orders converge.
  i := 0;
  FOR perm IN
    SELECT ARRAY[a, b, c, d, e] FROM generate_series(1, 5) a, generate_series(1, 5) b, generate_series(1, 5) c, generate_series(1, 5) d, generate_series(1, 5) e
    WHERE (SELECT count(DISTINCT x) FROM unnest(ARRAY[a, b, c, d, e]) x) = 5
  LOOP
    i := i + 1;
    FOREACH o IN ARRAY perm LOOP
      CASE o
        WHEN 1 THEN PERFORM t_send('invitee.created', 'A' || i);
        WHEN 2 THEN PERFORM t_send('invitee.canceled', 'A' || i, NULL, 'B' || i);
        WHEN 3 THEN PERFORM t_send('invitee.created', 'B' || i, 'A' || i);
        WHEN 4 THEN PERFORM t_send('invitee.canceled', 'B' || i, 'A' || i, 'C' || i);
        WHEN 5 THEN PERFORM t_send('invitee.created', 'C' || i, 'B' || i);
      END CASE;
    END LOOP;
    PERFORM t_expect('A' || i, 'canceled', 'order ' || perm::text);
    PERFORM t_expect('B' || i, 'canceled', 'order ' || perm::text);
    PERFORM t_expect('C' || i, 'active', 'order ' || perm::text);
    IF (SELECT rescheduled_to_invitee_uri FROM public.outreach_bookings WHERE invitee_uri = 'A' || i) <> 'B' || i THEN RAISE EXCEPTION 'link lost in order %', perm; END IF;
  END LOOP;
  IF i <> 120 THEN RAISE EXCEPTION 'ran % orders', i; END IF;
  -- the new booking arrives, the old one's cancel never does
  PERFORM t_send('invitee.created', 'm1'); PERFORM t_send('invitee.created', 'm2', 'm1');
  PERFORM t_expect('m1', 'canceled', 'missed cancel'); PERFORM t_expect('m2', 'active', 'missed cancel');
END $$;
RESET ROLE;
\echo 'outreach calendly migration: all checks passed'

-- S4-01C: verify 20261229000000_s4_01c_customer_journey_preferences.sql on a
-- THROWAWAY local Postgres with synthetic rows only.
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;

CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub', '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;

-- production shape: profiles exists; Supabase grants table privileges broadly by default
CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text NOT NULL DEFAULT 'operator');
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
INSERT INTO public.profiles VALUES
  ('a0000000-0000-0000-0000-00000000000a', 'operator'),
  ('b0000000-0000-0000-0000-00000000000b', 'operator');

-- apply twice: must be idempotent
\ir ../migrations/20261229000000_s4_01c_customer_journey_preferences.sql
\ir ../migrations/20261229000000_s4_01c_customer_journey_preferences.sql

-- 1. shape and constraints
DO $$ BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.customer_journey_preferences'::regclass) THEN
    RAISE EXCEPTION 'J1: RLS is not enabled'; END IF;
  IF (SELECT count(*) FROM pg_policies WHERE tablename = 'customer_journey_preferences') <> 1 THEN
    RAISE EXCEPTION 'J1: expected exactly one policy'; END IF;
END $$;

SET ROLE service_role;
INSERT INTO public.customer_journey_preferences (user_id, active_goals, primary_goal, goals_updated_at)
  VALUES ('a0000000-0000-0000-0000-00000000000a', ARRAY['start_business','obtain_financing'], 'obtain_financing', now());
INSERT INTO public.customer_journey_preferences (user_id, active_goals) VALUES ('b0000000-0000-0000-0000-00000000000b', ARRAY['coffee_services']);

DO $$ BEGIN
  BEGIN INSERT INTO public.customer_journey_preferences (user_id) VALUES ('a0000000-0000-0000-0000-00000000000a');
    RAISE EXCEPTION 'J2: duplicate row per account accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN UPDATE public.customer_journey_preferences SET active_goals = ARRAY['admin'] WHERE user_id = 'b0000000-0000-0000-0000-00000000000b';
    RAISE EXCEPTION 'J2: unknown goal accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE public.customer_journey_preferences SET primary_goal = 'become_supplier' WHERE user_id = 'b0000000-0000-0000-0000-00000000000b';
    RAISE EXCEPTION 'J2: primary outside active goals accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE public.customer_journey_preferences SET acknowledged = '[]'::jsonb WHERE user_id = 'b0000000-0000-0000-0000-00000000000b';
    RAISE EXCEPTION 'J2: non-object acknowledged accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE public.customer_journey_preferences SET version = 0 WHERE user_id = 'b0000000-0000-0000-0000-00000000000b';
    RAISE EXCEPTION 'J2: version 0 accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO public.customer_journey_preferences (user_id) VALUES ('c0000000-0000-0000-0000-00000000000c');
    RAISE EXCEPTION 'J2: row for a missing profile accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;

-- 3. optimistic concurrency: only the writer holding the current version wins
DO $$ DECLARE n int; before timestamptz; BEGIN
  SELECT updated_at INTO before FROM public.customer_journey_preferences WHERE user_id = 'a0000000-0000-0000-0000-00000000000a';
  PERFORM pg_sleep(0.01);
  UPDATE public.customer_journey_preferences SET active_goals = ARRAY['obtain_financing'], version = version + 1
    WHERE user_id = 'a0000000-0000-0000-0000-00000000000a' AND version = 1;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'J3: current-version write failed'; END IF;
  UPDATE public.customer_journey_preferences SET active_goals = ARRAY['start_business'], version = version + 1
    WHERE user_id = 'a0000000-0000-0000-0000-00000000000a' AND version = 1;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'J3: stale-version write was applied'; END IF;
  IF (SELECT active_goals FROM public.customer_journey_preferences WHERE user_id = 'a0000000-0000-0000-0000-00000000000a') <> ARRAY['obtain_financing'] THEN
    RAISE EXCEPTION 'J3: lost update'; END IF;
  IF (SELECT updated_at FROM public.customer_journey_preferences WHERE user_id = 'a0000000-0000-0000-0000-00000000000a') <= before THEN
    RAISE EXCEPTION 'J3: updated_at not maintained'; END IF;
END $$;
RESET ROLE;

-- 4. owners read only their own row and cannot write directly
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}', false);
DO $$ DECLARE n int; BEGIN
  IF (SELECT count(*) FROM public.customer_journey_preferences) <> 1 THEN RAISE EXCEPTION 'J4: owner sees other rows'; END IF;
  IF (SELECT user_id FROM public.customer_journey_preferences) <> 'a0000000-0000-0000-0000-00000000000a' THEN RAISE EXCEPTION 'J4: wrong row'; END IF;
  BEGIN UPDATE public.customer_journey_preferences SET active_goals = ARRAY['become_supplier'];
    RAISE EXCEPTION 'J4: owner can update directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.customer_journey_preferences (user_id) VALUES ('a0000000-0000-0000-0000-00000000000a');
    RAISE EXCEPTION 'J4: owner can insert directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.customer_journey_preferences;
    RAISE EXCEPTION 'J4: owner can delete directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- 5. guests see nothing
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$ BEGIN
  BEGIN PERFORM 1 FROM public.customer_journey_preferences; RAISE EXCEPTION 'J5: guests can read preferences';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', false);

-- 6. deleting an account removes its preferences (no orphans)
DELETE FROM public.profiles WHERE id = 'b0000000-0000-0000-0000-00000000000b';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.customer_journey_preferences WHERE user_id = 'b0000000-0000-0000-0000-00000000000b') THEN
    RAISE EXCEPTION 'J6: orphaned preferences'; END IF;
END $$;

-- 7. documented rollback, then forward again
DROP TABLE IF EXISTS public.customer_journey_preferences;
DROP FUNCTION IF EXISTS public.customer_journey_preferences_touch();
\ir ../migrations/20261229000000_s4_01c_customer_journey_preferences.sql
DO $$ BEGIN
  IF to_regclass('public.customer_journey_preferences') IS NULL THEN RAISE EXCEPTION 'J7: re-apply after rollback failed'; END IF;
END $$;

\echo 'S4-01C journey preferences harness: PASS'

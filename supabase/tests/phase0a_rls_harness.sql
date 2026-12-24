-- Phase 0A — local verification harness for
-- supabase/migrations/20261101000000_phase0a_rls_hardening.sql
--
-- Runs against a THROWAWAY local Postgres only (see
-- scripts/phase0a/verify-rls-migration.sh). It recreates the minimum of
-- Supabase's roles/auth helpers and the pre-Phase-0A policies, applies
-- the migration, then asserts behaviour with synthetic rows. Never run
-- this against a real project.

\set ON_ERROR_STOP on

-- ---- Supabase-like roles and auth helpers --------------------------
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE ROLE supabase_auth_admin LOGIN;
CREATE ROLE app_tester LOGIN;
GRANT anon, authenticated, service_role TO app_tester;

CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub', '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

-- ---- Pre-Phase-0A state (as in schema.sql + migrations) ------------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  email text, full_name text, phone text, city text,
  role text NOT NULL DEFAULT 'operator',
  locator_status text, verified boolean DEFAULT false,
  payout_routing_number text, payout_account_number text,
  storefront_tenant_id uuid
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public profiles are viewable by everyone" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "service_role_full_access_profiles" ON public.profiles FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE public.location_agreements (id serial PRIMARY KEY, contact text);
ALTER TABLE public.location_agreements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role full access" ON public.location_agreements FOR ALL USING (true) WITH CHECK (true);
CREATE TABLE public.non_circumvention_agreements (id serial PRIMARY KEY);
ALTER TABLE public.non_circumvention_agreements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role full access" ON public.non_circumvention_agreements FOR ALL USING (true) WITH CHECK (true);
CREATE TABLE public.time_entries (id serial PRIMARY KEY);
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "service_role_full_access_time_entries" ON public.time_entries FOR ALL USING (true) WITH CHECK (true);

-- tables that never had RLS
CREATE TABLE public.employees (id serial PRIMARY KEY, ssn_last4 text);
CREATE TABLE public.agreement_tokens (id serial PRIMARY KEY, token text);
-- browser-readable table with its own policy (must keep working)
CREATE TABLE public.coffee_pricing_tiers (id serial PRIMARY KEY, active boolean);
ALTER TABLE public.coffee_pricing_tiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone reads active tiers" ON public.coffee_pricing_tiers FOR SELECT USING (active);

-- Supabase default grants
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT INSERT ON public.profiles TO supabase_auth_admin;

-- signup trigger equivalent: handle_new_user copies metadata role
CREATE FUNCTION public.handle_new_user_sim(uid uuid, meta_role text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, role) VALUES (uid, 'new@example.test', coalesce(meta_role, 'requestor'));
END $$;
GRANT EXECUTE ON FUNCTION public.handle_new_user_sim(uuid, text) TO supabase_auth_admin;

INSERT INTO public.profiles (id, email, full_name, role, payout_routing_number, payout_account_number) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test', 'Alice', 'operator', '000000000', '1111'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test', 'Bob',   'operator', '000000000', '2222');
INSERT INTO public.employees (ssn_last4) VALUES ('0000');
INSERT INTO public.coffee_pricing_tiers (active) VALUES (true), (false);

-- ---- Show the problem BEFORE the migration -------------------------
SET ROLE anon;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.profiles WHERE payout_account_number IS NOT NULL) <> 2 THEN
    RAISE EXCEPTION 'precondition: anon should read payout data before migration';
  END IF;
END $$;
RESET ROLE;

-- ---- Apply the migration -------------------------------------------
\ir ../migrations/20261101000000_phase0a_rls_hardening.sql

-- ---- Assertions ----------------------------------------------------
-- A. anon can read no profile and no employee row
SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.profiles) <> 0 THEN RAISE EXCEPTION 'A1 anon still reads profiles'; END IF;
  IF (SELECT count(*) FROM public.coffee_pricing_tiers) <> 1 THEN RAISE EXCEPTION 'A2 anon lost active pricing tiers'; END IF;
END $$;
DO $$ BEGIN
  PERFORM count(*) FROM public.employees;
  RAISE EXCEPTION 'A3 anon can still query employees';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
DO $$ BEGIN
  UPDATE public.profiles SET role = 'admin';
  IF FOUND THEN RAISE EXCEPTION 'A4 anon updated a profile'; END IF;
END $$;
RESET ROLE;

-- B. authenticated user Alice
SET ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000a"}', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.profiles) <> 1 THEN RAISE EXCEPTION 'B1 should see only own profile'; END IF;
  UPDATE public.profiles SET full_name = 'Alice A' WHERE id = '00000000-0000-0000-0000-00000000000a';
  IF NOT FOUND THEN RAISE EXCEPTION 'B2 own contact update blocked'; END IF;
  UPDATE public.profiles SET full_name = 'hacked' WHERE id = '00000000-0000-0000-0000-00000000000b';
  IF FOUND THEN RAISE EXCEPTION 'B3 updated someone else'; END IF;
END $$;
DO $$ BEGIN
  UPDATE public.profiles SET role = 'admin' WHERE id = '00000000-0000-0000-0000-00000000000a';
  RAISE EXCEPTION 'B4 self role escalation allowed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
DO $$ BEGIN
  UPDATE public.profiles SET payout_account_number = '9999' WHERE id = '00000000-0000-0000-0000-00000000000a';
  RAISE EXCEPTION 'B5 direct payout update allowed';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;

-- C. service role (API routes) keeps full access, incl. role changes
SET ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false);
DO $$ BEGIN
  UPDATE public.profiles SET role = 'locator', locator_status = 'pending_approval'
   WHERE id = '00000000-0000-0000-0000-00000000000b';
  IF NOT FOUND THEN RAISE EXCEPTION 'C1 service role update blocked'; END IF;
  IF (SELECT count(*) FROM public.employees) <> 1 THEN RAISE EXCEPTION 'C2 service role lost employees'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', false);

-- D. signup trigger path (session_user = supabase_auth_admin): metadata role is clamped
\c - supabase_auth_admin
SELECT public.handle_new_user_sim('00000000-0000-0000-0000-0000000000c1', 'admin');
SELECT public.handle_new_user_sim('00000000-0000-0000-0000-0000000000c2', 'locator');
\c - postgres
DO $$ BEGIN
  IF (SELECT role FROM public.profiles WHERE id = '00000000-0000-0000-0000-0000000000c1') <> 'operator' THEN
    RAISE EXCEPTION 'D1 signup metadata admin not clamped'; END IF;
  IF (SELECT role FROM public.profiles WHERE id = '00000000-0000-0000-0000-0000000000c2') <> 'locator' THEN
    RAISE EXCEPTION 'D2 legitimate locator signup changed'; END IF;
END $$;

-- E. direct SQL (owner / SQL editor) can still grant staff roles
UPDATE public.profiles SET role = 'admin' WHERE id = '00000000-0000-0000-0000-00000000000a';

-- F. posture: no PUBLIC USING(true) policies, every table has RLS
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND qual = 'true' AND roles @> '{public}') THEN
    RAISE EXCEPTION 'F1 PUBLIC USING(true) policy remains'; END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity) THEN
    RAISE EXCEPTION 'F2 table without RLS remains'; END IF;
END $$;

-- G. idempotent: re-applying is safe
\ir ../migrations/20261101000000_phase0a_rls_hardening.sql

SELECT 'PHASE0A RLS HARNESS: ALL ASSERTIONS PASSED' AS result;

-- Verify 20270102100000_machine_listings_server_only_access.sql on a
-- production-shaped stand-in (synthetic rows). THROWAWAY local Postgres only.
\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;

CREATE TABLE public.machine_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_by uuid NOT NULL, title text NOT NULL,
  city text, state text, asking_price numeric, contact_email text, contact_phone text, admin_notes text,
  wholesale_price_cents int, manufacturer_shipping_notes text, status text NOT NULL DEFAULT 'pending');
-- A dependent table, to prove foreign keys still work afterwards.
CREATE TABLE public.machine_listing_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), listing_id uuid NOT NULL REFERENCES public.machine_listings(id));
ALTER TABLE public.machine_listings ENABLE ROW LEVEL SECURITY;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
CREATE POLICY machine_listings_select_public ON public.machine_listings FOR SELECT USING (true);
CREATE POLICY machine_listings_insert_own ON public.machine_listings FOR INSERT WITH CHECK (auth.uid() = created_by);
CREATE POLICY machine_listings_update_own ON public.machine_listings FOR UPDATE USING (auth.uid() = created_by);
CREATE POLICY machine_listings_delete_own ON public.machine_listings FOR DELETE USING (auth.uid() = created_by);
CREATE POLICY machine_listings_service_role_all ON public.machine_listings FOR ALL TO service_role USING (true) WITH CHECK (true);
INSERT INTO public.machine_listings (id, created_by, title, contact_email, admin_notes, status) VALUES
  ('a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Synthetic pending', 'seller@example.test', 'note', 'pending'),
  ('a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'Synthetic active', 'other@example.test', NULL, 'active');
SET request.jwt.claim.sub = 'b0000000-0000-0000-0000-000000000001';

-- BEFORE: both holes are real in this stand-in.
SET ROLE anon;
DO $$ BEGIN
  IF (SELECT count(contact_email) FROM public.machine_listings) <> 2 THEN RAISE EXCEPTION 'setup: anon read not reproduced'; END IF;
END $$;
SET ROLE authenticated;
DO $$ DECLARE n int; BEGIN
  UPDATE public.machine_listings SET status = 'active' WHERE id = 'a0000000-0000-0000-0000-000000000001';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'setup: self-approval not reproduced'; END IF;
END $$;
RESET ROLE;
UPDATE public.machine_listings SET status = 'pending' WHERE id = 'a0000000-0000-0000-0000-000000000001';
CREATE TEMP TABLE before_rows AS SELECT * FROM public.machine_listings;

-- Apply twice: the second run must be a no-op.
\ir ../migrations/20270102100000_machine_listings_server_only_access.sql
\ir ../migrations/20270102100000_machine_listings_server_only_access.sql

-- AFTER: every public operation is refused.
DO $$
DECLARE r text; q text; refused boolean;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH q IN ARRAY ARRAY[
      'SELECT 1 FROM public.machine_listings',
      'SELECT contact_email FROM public.machine_listings',
      'INSERT INTO public.machine_listings (created_by, title, status) VALUES (auth.uid(), ''x'', ''active'')',
      'UPDATE public.machine_listings SET status = ''active''',
      'DELETE FROM public.machine_listings',
      'TRUNCATE public.machine_listings CASCADE'] LOOP
      refused := false;
      EXECUTE format('SET LOCAL ROLE %I', r);
      BEGIN EXECUTE q; EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
      RESET ROLE;
      IF NOT refused THEN RAISE EXCEPTION '% can still run: %', r, q; END IF;
    END LOOP;
  END LOOP;
  IF (SELECT array_agg(policyname::text) FROM pg_policies WHERE tablename = 'machine_listings')
     IS DISTINCT FROM ARRAY['machine_listings_service_role_all'] THEN RAISE EXCEPTION 'unexpected policies remain'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.machine_listings'::regclass) THEN RAISE EXCEPTION 'RLS off'; END IF;
  IF EXISTS (SELECT * FROM before_rows EXCEPT SELECT * FROM public.machine_listings) THEN RAISE EXCEPTION 'rows changed'; END IF;
END $$;

-- The server still does everything, including dependent rows.
SET ROLE service_role;
INSERT INTO public.machine_listings (id, created_by, title) VALUES
  ('a0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000001', 'Synthetic server insert');
UPDATE public.machine_listings SET status = 'active' WHERE id = 'a0000000-0000-0000-0000-000000000003';
INSERT INTO public.machine_listing_purchases (listing_id) VALUES ('a0000000-0000-0000-0000-000000000003');
DELETE FROM public.machine_listing_purchases;
DELETE FROM public.machine_listings WHERE id = 'a0000000-0000-0000-0000-000000000003';
DO $$ BEGIN IF (SELECT count(*) FROM public.machine_listings) <> 2 THEN RAISE EXCEPTION 'service role read failed'; END IF; END $$;
RESET ROLE;
SELECT 'machine_listings access: PASS';

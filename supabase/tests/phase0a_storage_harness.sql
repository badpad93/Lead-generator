-- Phase 0A — local harness for 20261101000500_sec15_private_document_buckets.sql
-- THROWAWAY local Postgres only. Minimal stand-in for Supabase's storage schema,
-- the real 013/042 migrations replayed, then behaviour asserted with synthetic rows.
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub', '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true), '')::json->>'role' $$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean DEFAULT false);
CREATE TABLE storage.objects (id serial PRIMARY KEY, bucket_id text, name text, owner uuid);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text);
GRANT USAGE ON SCHEMA storage, public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA storage, public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA storage TO anon, authenticated, service_role;

\ir ../migrations/013_documents_bucket.sql
\ir ../migrations/042_storage_buckets.sql
INSERT INTO storage.buckets (id, name, public) VALUES ('documents','documents',true) ON CONFLICT (id) DO UPDATE SET public = true;
INSERT INTO public.profiles VALUES ('00000000-0000-0000-0000-0000000000a1','sales'), ('00000000-0000-0000-0000-0000000000b1','operator');
INSERT INTO storage.objects (bucket_id, name) VALUES ('sales-documents','contracts/x.pdf'), ('document-templates','t.docx'), ('documents','machine-listings/p.jpg');

-- precondition: anon can list contracts today
SET ROLE anon; SELECT set_config('request.jwt.claims','{"role":"anon"}',false);
DO $$ BEGIN IF (SELECT count(*) FROM storage.objects WHERE bucket_id='sales-documents') <> 1 THEN RAISE EXCEPTION 'precondition failed'; END IF; END $$;
RESET ROLE;

\ir ../migrations/20261101000500_sec15_private_document_buckets.sql

DO $$ BEGIN
  IF (SELECT public FROM storage.buckets WHERE id='sales-documents') THEN RAISE EXCEPTION 'S1 sales-documents still public'; END IF;
  IF (SELECT public FROM storage.buckets WHERE id='document-templates') THEN RAISE EXCEPTION 'S2 document-templates still public'; END IF;
  IF NOT (SELECT public FROM storage.buckets WHERE id='documents') THEN RAISE EXCEPTION 'S3 documents bucket must stay public for listing photos'; END IF;
  IF (SELECT count(*) FROM storage.objects) <> 3 THEN RAISE EXCEPTION 'S4 objects deleted'; END IF;
END $$;

SET ROLE anon; SELECT set_config('request.jwt.claims','{"role":"anon"}',false);
DO $$ BEGIN IF (SELECT count(*) FROM storage.objects) <> 0 THEN RAISE EXCEPTION 'S5 anon can still list objects'; END IF; END $$;
RESET ROLE;

SET ROLE authenticated; SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000b1"}',false);
DO $$ BEGIN
  IF (SELECT count(*) FROM storage.objects) <> 0 THEN RAISE EXCEPTION 'S6 operator can list private/staff objects'; END IF;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('documents','machine-listings/new.jpg');  -- listing photo upload still allowed
END $$;
DO $$ BEGIN
  INSERT INTO storage.objects (bucket_id, name) VALUES ('sales-documents','contracts/evil.pdf');
  RAISE EXCEPTION 'S7 operator uploaded to sales-documents';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

SET ROLE authenticated; SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000a1"}',false);
DO $$ BEGIN
  INSERT INTO storage.objects (bucket_id, name) VALUES ('sales-documents','contracts/ok.pdf');
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id='documents') < 1 THEN RAISE EXCEPTION 'S8 staff lost documents read'; END IF;
END $$;
RESET ROLE;

\ir ../migrations/20261101000500_sec15_private_document_buckets.sql
SELECT 'PHASE0A STORAGE HARNESS: ALL ASSERTIONS PASSED' AS result;

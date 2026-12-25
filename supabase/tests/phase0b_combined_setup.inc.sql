-- Phase 0B: shared synthetic schema + rows for the combined-order harnesses.
-- Minimal stand-ins for the tables the four Phase 0A migrations touch.
-- Synthetic data only.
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
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean DEFAULT false);
CREATE TABLE storage.objects (id serial PRIMARY KEY, bucket_id text, name text, owner uuid);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, role text, full_name text, locator_status text, verified boolean DEFAULT false);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public profiles are viewable by everyone" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
CREATE TABLE public.location_agreements (id uuid PRIMARY KEY, body text);
CREATE TABLE public.non_circumvention_agreements (id uuid PRIMARY KEY, body text);
CREATE TABLE public.time_entries (id uuid PRIMARY KEY, hours numeric);
CREATE TABLE public.commission_rules (id uuid PRIMARY KEY, pct numeric);
CREATE TABLE public.sales_leads (id uuid PRIMARY KEY, business_name text, email text);
CREATE TABLE public.sales_orders (id uuid PRIMARY KEY, lead_id uuid REFERENCES public.sales_leads(id), total numeric);
CREATE TABLE public.order_items (id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE, qty int);
CREATE TABLE public.sales_documents (id uuid PRIMARY KEY, order_id uuid REFERENCES public.sales_orders(id), file_url text);

GRANT USAGE ON SCHEMA auth, storage, public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA storage, public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA storage TO anon, authenticated, service_role;
-- Supabase's default privileges: new public tables are granted to the API roles
-- (migrations then revoke what they must).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;

INSERT INTO storage.buckets VALUES ('sales-documents','sales-documents',true), ('document-templates','document-templates',true), ('documents','documents',true);
INSERT INTO storage.objects (bucket_id, name) VALUES ('sales-documents','contracts/a.pdf'), ('document-templates','t.docx');
INSERT INTO public.profiles VALUES
  ('00000000-0000-0000-0000-0000000000a1','admin','Synthetic Admin',null,true),
  ('00000000-0000-0000-0000-0000000000b1','operator','Synthetic Operator',null,false),
  ('00000000-0000-0000-0000-0000000000c1','locator','Synthetic Locator','pending_approval',false);
INSERT INTO public.location_agreements VALUES ('10000000-0000-0000-0000-000000000001','synthetic');
INSERT INTO public.non_circumvention_agreements VALUES ('20000000-0000-0000-0000-000000000001','synthetic');
INSERT INTO public.time_entries VALUES ('30000000-0000-0000-0000-000000000001',2), ('30000000-0000-0000-0000-000000000002',3);
INSERT INTO public.commission_rules VALUES ('40000000-0000-0000-0000-000000000001',5);
INSERT INTO public.sales_leads VALUES ('50000000-0000-0000-0000-000000000001','Synthetic Co','lead1@example.test'), ('50000000-0000-0000-0000-000000000002','Synthetic Co','lead2@example.test');
INSERT INTO public.sales_orders VALUES ('60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',100), ('60000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002',200);
INSERT INTO public.order_items VALUES ('70000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1), ('70000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001',2), ('70000000-0000-0000-0000-000000000003','60000000-0000-0000-0000-000000000002',1);
INSERT INTO public.sales_documents VALUES ('80000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','sales-documents/contracts/a.pdf');

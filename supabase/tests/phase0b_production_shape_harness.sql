-- Phase 0B finalization: production-shaped verification of M1-M4.
--
-- Rebuilds, with SYNTHETIC rows only, the production objects the four
-- Phase 0A migrations interact with. Names, column lists, policies, triggers,
-- foreign keys and unique indexes were read from production catalog metadata
-- on 2026-12-26 (no customer rows were read). Then it applies the migrations
-- in the data-protection order M1 -> M3 -> M4 -> M2, asserts behaviour,
-- re-applies all four (idempotency) and asserts again.
--
-- THROWAWAY local Postgres only (scripts/phase0a/verify-rls-migration.sh).
\set ON_ERROR_STOP on

-- ---- Supabase-like roles, auth and storage ----------------------------
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin NOLOGIN; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub', '')::uuid $$;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb, email_confirmed_at timestamptz);
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean DEFAULT false);
CREATE TABLE storage.objects (id serial PRIMARY KEY, bucket_id text, name text, owner uuid);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- ---- profiles: production column list, policies and triggers ----------
CREATE TABLE public.profiles (
  id uuid NOT NULL PRIMARY KEY, full_name text, email text, avatar_url text, role text NOT NULL DEFAULT 'operator',
  company_name text, phone text, website text, bio text, city text, state text, zip text, country text,
  verified boolean, rating numeric, review_count integer, created_at timestamptz DEFAULT now(), address text,
  digest_opt_in boolean, digest_frequency text, digest_last_sent_at timestamptz, featured boolean DEFAULT false,
  stripe_customer_id text, stripe_subscription_id text, stripe_account_id text, stripe_onboarding_complete boolean,
  coffee_access_enabled boolean, coffee_agreement_signed boolean, coffee_application_status text,
  payout_email text, payout_bank_name text, payout_routing_number text, payout_account_number text,
  payout_notes text, payout_method text, locator_status text, email_verified boolean, email_verified_at timestamptz,
  qb_customer_id text, qb_customer_created_at timestamptz, operator_marketplace_rating numeric,
  operator_marketplace_rating_count integer, notification_preferences jsonb, coffee_pricing_tier_id uuid,
  referring_sales_rep_name text, logo_url text, is_provisional boolean, provisional_created_at timestamptz,
  claimed_at timestamptz, marketing_consent boolean, marketing_consent_at timestamptz, hire_date date,
  deleted_at timestamptz, storefront_tenant_id uuid, storefront_enrolled_at timestamptz, storefront_enrollment_source text);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public profiles are viewable by everyone" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- production trigger functions (copied verbatim from the catalog)
CREATE FUNCTION public.check_featured_operator_limit() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NEW.featured = true AND NEW.role = 'operator' THEN
    IF (SELECT count(*) FROM profiles WHERE role = 'operator' AND featured = true AND state = NEW.state AND id != NEW.id) >= 3 THEN
      RAISE EXCEPTION 'Maximum 3 featured operators per state reached for state %', NEW.state;
    END IF;
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER trg_check_featured_operator_limit BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.check_featured_operator_limit();
CREATE FUNCTION public.storefront_guard_profile_tenant_change() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NEW.storefront_tenant_id IS DISTINCT FROM OLD.storefront_tenant_id THEN
    IF current_setting('request.jwt.claims', true)::jsonb ->> 'role' <> 'service_role' THEN
      RAISE EXCEPTION 'profiles.storefront_tenant_id can only be changed by an admin via the audited transfer endpoint'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER trg_profiles_storefront_tenant_guard BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.storefront_guard_profile_tenant_change();
CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  incoming_role text := COALESCE(meta->>'role', 'operator');
  safe_role text;
BEGIN
  IF incoming_role IN ('operator','locator','location_manager','requestor','admin','sales','sales_manager',
                       'director_of_sales','market_leader','placement_partner') THEN
    safe_role := incoming_role;
  ELSE
    safe_role := 'operator';
  END IF;
  INSERT INTO public.profiles (id, email, full_name, phone, role, email_verified)
  VALUES (NEW.id, NEW.email, COALESCE(meta->>'full_name',''), COALESCE(meta->>'phone',''), safe_role,
          COALESCE(NEW.email_confirmed_at IS NOT NULL, false))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END; $f$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ---- tables with PUBLIC "allow all" policies in production -------------
CREATE TABLE public.sales_leads (id uuid PRIMARY KEY, business_name text);
CREATE TABLE public.location_agreements (id uuid PRIMARY KEY, token text UNIQUE, lead_id uuid REFERENCES public.sales_leads(id));
CREATE TABLE public.non_circumvention_agreements (id uuid PRIMARY KEY, token text UNIQUE, lead_id uuid REFERENCES public.sales_leads(id));
CREATE TABLE public.time_entries (id uuid PRIMARY KEY, hours numeric);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['location_agreements','non_circumvention_agreements','time_entries'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP; END $$;
CREATE POLICY "Service role full access" ON public.location_agreements FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Service role full access" ON public.non_circumvention_agreements FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY service_role_full_access_time_entries ON public.time_entries FOR ALL USING (true) WITH CHECK (true);
-- a legitimately public catalog table that must stay readable
CREATE TABLE public.machine_listings (id uuid PRIMARY KEY, title text);
ALTER TABLE public.machine_listings ENABLE ROW LEVEL SECURITY;
CREATE POLICY machine_listings_select_public ON public.machine_listings FOR SELECT USING (true);

-- ---- every production foreign key to sales_leads, same delete actions ----
CREATE TABLE public.sales_orders (id uuid PRIMARY KEY, lead_id uuid REFERENCES public.sales_leads(id), total numeric);
CREATE TABLE public.order_items (id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE, qty int);
CREATE TABLE public.sales_documents (id uuid PRIMARY KEY, order_id uuid REFERENCES public.sales_orders(id), file_url text);
CREATE TABLE public.commission_rules (id uuid PRIMARY KEY, pct numeric);
CREATE TABLE public.intake_leads (id uuid PRIMARY KEY, sales_lead_id uuid REFERENCES public.sales_leads(id));
CREATE TABLE public.invoices (id uuid PRIMARY KEY, lead_id uuid REFERENCES public.sales_leads(id) ON DELETE SET NULL);
CREATE TABLE public.lead_emails (id uuid PRIMARY KEY, lead_id uuid REFERENCES public.sales_leads(id) ON DELETE CASCADE);
CREATE TABLE public.locations (id uuid PRIMARY KEY, sales_lead_id uuid REFERENCES public.sales_leads(id));
CREATE TABLE public.pipeline_items (id uuid PRIMARY KEY, lead_id uuid REFERENCES public.sales_leads(id));
CREATE TABLE public.sales_deals (id uuid PRIMARY KEY, lead_id uuid REFERENCES public.sales_leads(id));
CREATE TABLE public.sales_lead_activities (id uuid PRIMARY KEY, lead_id uuid REFERENCES public.sales_leads(id) ON DELETE CASCADE);
CREATE TABLE public.sales_order_locations (id uuid PRIMARY KEY, order_id uuid REFERENCES public.sales_orders(id),
  lead_id uuid REFERENCES public.sales_leads(id) ON DELETE SET NULL);
CREATE UNIQUE INDEX ux_sales_order_locations_order_lead ON public.sales_order_locations (order_id, lead_id) WHERE lead_id IS NOT NULL;
CREATE TABLE public.user_listings (id uuid PRIMARY KEY, source_lead_id uuid REFERENCES public.sales_leads(id) ON DELETE SET NULL);
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);  -- production: every table has RLS
  END LOOP; END $$;

-- ---- storage: production buckets and object policies (names as in production) ----
INSERT INTO storage.buckets VALUES ('sales-documents','sales-documents',true), ('document-templates','document-templates',true),
  ('documents','documents',true), ('profile-media','profile-media',true);
CREATE POLICY sales_documents_public_select ON storage.objects FOR SELECT TO anon USING (bucket_id='sales-documents');
CREATE POLICY sales_documents_authenticated_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id='sales-documents');
CREATE POLICY sales_documents_authenticated_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='sales-documents');
CREATE POLICY sales_documents_service_role_all ON storage.objects FOR ALL TO service_role USING (bucket_id='sales-documents');
CREATE POLICY doc_templates_public_select ON storage.objects FOR SELECT TO anon USING (bucket_id='document-templates');
CREATE POLICY doc_templates_authenticated_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id='document-templates');
CREATE POLICY doc_templates_authenticated_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='document-templates');
CREATE POLICY documents_public_select ON storage.objects FOR SELECT TO anon USING (bucket_id='documents');
CREATE POLICY documents_authenticated_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id='documents');
CREATE POLICY documents_authenticated_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='documents');
CREATE POLICY profile_media_public_select ON storage.objects FOR SELECT TO anon USING (bucket_id='profile-media');

-- ---- Supabase grants -------------------------------------------------
GRANT USAGE ON SCHEMA auth, storage, public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA storage, public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA storage TO anon, authenticated, service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
GRANT INSERT ON auth.users TO supabase_auth_admin;

-- ---- synthetic rows ----------------------------------------------------
INSERT INTO public.profiles (id, role, full_name, email, phone, state, locator_status, featured, payout_email) VALUES
  ('00000000-0000-0000-0000-0000000000a1','admin','Synthetic Admin','admin@example.test','555-0100','TX',null,false,null),
  ('00000000-0000-0000-0000-0000000000b1','operator','Synthetic Operator','op@example.test','555-0101','TX',null,true,'payout@example.test'),
  ('00000000-0000-0000-0000-0000000000b2','operator','Featured Two','op2@example.test',null,'TX',null,true,null),
  ('00000000-0000-0000-0000-0000000000b3','operator','Featured Three','op3@example.test',null,'TX',null,true,null),
  ('00000000-0000-0000-0000-0000000000b4','operator','Not Featured','op4@example.test',null,'TX',null,false,null),
  ('00000000-0000-0000-0000-0000000000c1','locator','Pending Locator','loc@example.test',null,'TX','pending_approval',false,null),
  ('00000000-0000-0000-0000-0000000000d1','sales','Synthetic Rep','rep@example.test',null,'TX',null,false,null),
  ('00000000-0000-0000-0000-0000000000e1','placement_partner','Synthetic Partner','pp@example.test',null,'TX',null,false,null);
INSERT INTO public.machine_listings VALUES ('90000000-0000-0000-0000-000000000001','Synthetic machine');
INSERT INTO public.location_agreements VALUES ('10000000-0000-0000-0000-000000000001','tok-la-1',null);
INSERT INTO public.non_circumvention_agreements VALUES ('20000000-0000-0000-0000-000000000001','tok-nca-1',null);
INSERT INTO public.time_entries VALUES ('30000000-0000-0000-0000-000000000001',2), ('30000000-0000-0000-0000-000000000002',3);
INSERT INTO public.commission_rules VALUES ('40000000-0000-0000-0000-000000000001',5), ('40000000-0000-0000-0000-000000000002',7);
INSERT INTO public.sales_leads VALUES
  ('50000000-0000-0000-0000-000000000001','Keep Co'), ('50000000-0000-0000-0000-000000000002','Keep Co (dupe)'),
  ('50000000-0000-0000-0000-000000000003','Collide Keep'), ('50000000-0000-0000-0000-000000000004','Collide Dupe');
INSERT INTO public.sales_orders VALUES
  ('60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',100),
  ('60000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000002',200),
  ('60000000-0000-0000-0000-000000000003','50000000-0000-0000-0000-000000000003',300);
INSERT INTO public.order_items VALUES
  ('70000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001',1),
  ('70000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001',2),
  ('70000000-0000-0000-0000-000000000003','60000000-0000-0000-0000-000000000002',1);
INSERT INTO public.sales_documents VALUES ('80000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','sales-documents/contracts/a.pdf');
INSERT INTO public.intake_leads VALUES ('a0000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002');
INSERT INTO public.invoices VALUES ('a1000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002');
INSERT INTO public.lead_emails VALUES ('a2000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002');
INSERT INTO public.sales_lead_activities VALUES ('a3000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002');
INSERT INTO public.sales_order_locations VALUES
  ('a4000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000003','50000000-0000-0000-0000-000000000003'),
  ('a4000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000003','50000000-0000-0000-0000-000000000004');
INSERT INTO storage.objects (bucket_id, name) VALUES ('sales-documents','contracts/a.pdf'), ('document-templates','t.docx'), ('documents','photos/m.jpg');

-- snapshot of every existing profile, to prove accounts are preserved
CREATE TABLE public.zz_profile_snapshot AS SELECT id, md5(to_jsonb(p)::text) AS h FROM public.profiles p;
REVOKE ALL ON public.zz_profile_snapshot FROM anon, authenticated;

-- ---- apply in data-protection order -------------------------------------
\ir ../migrations/20261101000000_phase0a_rls_hardening.sql
\ir ../migrations/20261101000500_sec15_private_document_buckets.sql
\ir ../migrations/20261101000200_phase0a_deleted_record_archive.sql
\ir ../migrations/20261101000100_phase0a_safe_lead_merge.sql

\ir phase0b_production_shape_assert.inc.sql

-- ---- re-apply all four (duplicate execution) and re-assert the access rules ----
\ir ../migrations/20261101000000_phase0a_rls_hardening.sql
\ir ../migrations/20261101000500_sec15_private_document_buckets.sql
\ir ../migrations/20261101000200_phase0a_deleted_record_archive.sql
\ir ../migrations/20261101000100_phase0a_safe_lead_merge.sql
DO $$ BEGIN
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='profiles') <> 3 THEN
    RAISE EXCEPTION 'R1: profiles policies duplicated or missing after re-apply'; END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgname='phase0a_profiles_guard') <> 1 THEN RAISE EXCEPTION 'R2: guard trigger count'; END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND policyname IN ('sales_documents_staff_insert','documents_staff_select')) <> 2 THEN
    RAISE EXCEPTION 'R3: storage staff policies'; END IF;
  IF (SELECT count(*) FROM public.deleted_record_archive) <> 2 THEN RAISE EXCEPTION 'R4: archive rows lost on re-apply'; END IF;
  IF (SELECT count(*) FROM public.sales_lead_merges) <> 1 THEN RAISE EXCEPTION 'R5: merge audit rows lost on re-apply'; END IF;
END $$;
SET ROLE anon; SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$ BEGIN IF (SELECT count(*) FROM public.profiles) <> 0 THEN RAISE EXCEPTION 'R6: anon reads profiles after re-apply'; END IF; END $$;
RESET ROLE; SELECT set_config('request.jwt.claims', '', false);
\echo 'PHASE0B PRODUCTION-SHAPE HARNESS: ALL ASSERTIONS PASSED'

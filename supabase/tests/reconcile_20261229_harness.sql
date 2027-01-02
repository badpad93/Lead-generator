-- ============================================================================
-- Harness: 2026-12-29 production reconcile package.
-- ============================================================================
-- Runs on a THROWAWAY local Postgres (16+) only, through
-- scripts/migration-reconciliation/verify-reconcile-package.sh.
-- Every row below is synthetic (example.test addresses, fake ids).
--
-- 1. Recreate the Supabase pieces the migrations rely on (roles, auth.users,
--    auth.uid(), storage.buckets, the default privileges that grant anon and
--    authenticated full table rights, and the ensure_rls event trigger).
-- 2. Load the production-shaped tables generated from the live catalog.
-- 3. Seed synthetic rows whose shape matches production (role mix, invoice
--    state, listing and coffee statuses, overdue workflows, empty ratings).
-- 4. Apply the package twice (idempotency), in the order the migration agent
--    will use, then assert the end state.
-- ============================================================================

\set ON_ERROR_STOP 1
SET client_min_messages = warning;

-- ---------------------------------------------------------------- 1. Supabase
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- Supabase has it in the extensions schema

CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid $$;
CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('request.jwt.claims', true)::json->>'role', '') $$;

CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. Shape
\i supabase/tests/reconcile_20261229_production_shape.inc.sql

CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  EXECUTE FUNCTION public.rls_auto_enable();

-- ---------------------------------------------------------------- 3. Seeds
INSERT INTO auth.users (id, email)
SELECT ('00000000-0000-4000-8000-0000000000' || lpad(g::text, 2, '0'))::uuid, 'user' || g || '@example.test'
FROM generate_series(1, 20) g;

INSERT INTO public.profiles (id, email, full_name, role)
SELECT u.id, u.email, 'Synthetic ' || g,
       (ARRAY['operator','operator','operator','requestor','sales','customer','customer',
              'locator','locator','location_manager','admin','admin','placement_partner',
              'operator','operator','requestor','sales','customer','operator','operator'])[g]
FROM generate_series(1, 20) g
JOIN auth.users u ON u.id = ('00000000-0000-4000-8000-0000000000' || lpad(g::text, 2, '0'))::uuid;

-- Eight open QuickBooks invoices: sent, no due date, never reminded (the live shape).
INSERT INTO public.invoices (id, buyer_email, buyer_name, total_cents, balance_due_cents, currency,
                             due_date, sent_at, status, provider, provider_invoice_id)
SELECT gen_random_uuid(), 'buyer' || g || '@example.test', 'Buyer ' || g, 25000, 25000, 'USD',
       NULL, now() - (g * interval '9 days'), 'open', 'quickbooks', 'qb-synthetic-' || g
FROM generate_series(1, 8) g;
-- One paid invoice and one draft that was never sent.
INSERT INTO public.invoices (id, buyer_email, total_cents, balance_due_cents, currency, sent_at, status, provider, provider_invoice_id)
VALUES (gen_random_uuid(), 'paid@example.test', 10000, 0, 'USD', now() - interval '40 days', 'paid', 'quickbooks', 'qb-synthetic-paid'),
       (gen_random_uuid(), 'draft@example.test', 10000, 10000, 'USD', NULL, 'draft', 'quickbooks', 'qb-synthetic-draft');

INSERT INTO public.payments (id, amount_cents, status, provider, provider_payment_id)
VALUES (gen_random_uuid(), 10000, 'paid', 'quickbooks', 'qb-pay-synthetic-1');

INSERT INTO public.machine_listings (id, title, status, quantity)
SELECT gen_random_uuid(), 'Synthetic listing ' || g, CASE WHEN g = 8 THEN 'rejected' ELSE 'active' END, 1
FROM generate_series(1, 8) g;

INSERT INTO public.machine_listing_purchases (id, status, email)
SELECT gen_random_uuid(), 'pending', 'mlp' || g || '@example.test' FROM generate_series(1, 6) g;

INSERT INTO public.coffee_orders (id, order_number, status)
SELECT gen_random_uuid(), 'CO-SYN-' || g,
       (ARRAY['shipped','cancelled','awaiting_payment','processing','delivered'])[1 + (g % 5)]
FROM generate_series(1, 15) g;

INSERT INTO public.sales_deals (id, business_name, stage)
VALUES (gen_random_uuid(), 'Synthetic Deal A', 'new'), (gen_random_uuid(), 'Synthetic Deal B', 'won');

INSERT INTO public.sales_goals (id, user_id, period)
VALUES (gen_random_uuid(), '00000000-0000-4000-8000-000000000005', 'monthly'),
       (gen_random_uuid(), '00000000-0000-4000-8000-000000000017', 'monthly');

INSERT INTO public.agreement_tokens (id, token, status)
VALUES (gen_random_uuid(), 'tok-synthetic-1', 'signed'), (gen_random_uuid(), 'tok-synthetic-2', 'pending');

INSERT INTO public.warehouses (id, code, name) VALUES (gen_random_uuid(), 'SYN-1', 'Synthetic warehouse');
INSERT INTO public.inventory_configuration DEFAULT VALUES;

INSERT INTO public.workflows (id, title, due_date, overall_status)
SELECT gen_random_uuid(), 'Synthetic workflow ' || g,
       CASE WHEN g <= 4 THEN now() - interval '5 days' ELSE now() + interval '5 days' END, 'in_progress'
FROM generate_series(1, 6) g;

INSERT INTO public.time_entries (id, user_id, clock_in)
VALUES (gen_random_uuid(), '00000000-0000-4000-8000-000000000005', now() - interval '1 day');

INSERT INTO public.workflow_notification_rules
  (trigger_event, template_key, enabled, send_once, send_to_customer, send_to_assignee, description)
VALUES ('deadline.overdue', 'overdue_employee', true, false, false, true, 'Synthetic existing assignee rule');

INSERT INTO public.placement_partners (id)
SELECT id FROM public.profiles WHERE role = 'placement_partner';

INSERT INTO public.assistant_threads (id, user_id, status)
VALUES (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', 'open');

INSERT INTO storage.buckets (id, name, public) VALUES
  ('contractor-onboarding-documents','contractor-onboarding-documents',false),('document-templates','document-templates',false),
  ('documents','documents',true),('financing-completed-applications','financing-completed-applications',false),
  ('location-service-locators','location-service-locators',true),('manufacturer-partner-docs','manufacturer-partner-docs',false),
  ('marketing-gondola','marketing-gondola',true),('payment-proofs','payment-proofs',false),
  ('payroll-documents','payroll-documents',false),('placement-partner-docs','placement-partner-docs',false),
  ('placement-submissions','placement-submissions',false),('profile-media','profile-media',true),
  ('sales-documents','sales-documents',false),('smart-cooler-machines','smart-cooler-machines',true),
  ('storefront-brand','storefront-brand',true),('user-agreements','user-agreements',false),
  ('vending-brand-logos','vending-brand-logos',true),('website-request-media','website-request-media',false);

CREATE TEMP TABLE harness_before AS
SELECT
  (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'profiles_role_check') AS role_check,
  (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'coffee_orders_status_check') AS coffee_check,
  (SELECT md5(pg_get_functiondef('public.touch_updated_at()'::regprocedure))) AS touch_md5,
  (SELECT count(*) FROM public.profiles) AS profiles,
  (SELECT count(*) FROM public.invoices) AS invoices;

-- ---------------------------------------------------------------- 4. Package (twice)
\echo '--- package: first pass'
\ir apply_reconcile_20261229.inc.sql
\echo '--- package: second pass (idempotency)'
\ir apply_reconcile_20261229.inc.sql

-- ---------------------------------------------------------------- 5. Assertions
SET client_min_messages = notice;
DO $$
DECLARE
  b record;
  n int;
  missing text;
BEGIN
  SELECT * INTO b FROM harness_before;

  -- Role check untouched (031 must not have rewritten it).
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'profiles_role_check') IS DISTINCT FROM b.role_check THEN
    RAISE EXCEPTION 'FAIL: profiles_role_check changed';
  END IF;
  IF (SELECT count(*) FROM public.profiles) <> b.profiles THEN RAISE EXCEPTION 'FAIL: profiles row count changed'; END IF;
  RAISE NOTICE 'PASS: profiles_role_check and profiles unchanged';

  -- Sales markets: tables, RLS, no anon/authenticated rights.
  FOREACH missing IN ARRAY ARRAY['sales_markets','market_members','market_leaders'] LOOP
    IF to_regclass('public.' || missing) IS NULL THEN RAISE EXCEPTION 'FAIL: % missing', missing; END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || missing)::regclass) THEN RAISE EXCEPTION 'FAIL: % RLS off', missing; END IF;
    IF has_table_privilege('anon', 'public.' || missing, 'SELECT') OR has_table_privilege('authenticated', 'public.' || missing, 'SELECT') THEN
      RAISE EXCEPTION 'FAIL: % readable by anon/authenticated', missing;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: sales market tables present, RLS on, service-role only';

  -- 106: no existing open invoice is left in a state that triggers the "sent" email.
  SELECT count(*) INTO n FROM public.invoices
   WHERE status IN ('open','partially_paid','overdue') AND balance_due_cents > 0
     AND sent_at IS NOT NULL AND last_reminder_stage IS NULL;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: % existing open invoices would get the sent email', n; END IF;
  IF EXISTS (SELECT 1 FROM public.invoices WHERE last_reminder_stage = 'sent' AND last_reminder_at IS DISTINCT FROM sent_at) THEN
    RAISE EXCEPTION 'FAIL: backfill invented a reminder time';
  END IF;
  IF EXISTS (SELECT 1 FROM public.invoices WHERE sent_at IS NULL AND last_reminder_stage IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL: backfill touched an unsent invoice';
  END IF;
  IF (SELECT count(*) FROM public.invoices) <> b.invoices THEN RAISE EXCEPTION 'FAIL: invoice row count changed'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.payment_reconciliation_exceptions'::regclass)
     OR has_table_privilege('anon', 'public.payment_reconciliation_exceptions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.payment_reconciliation_exceptions', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: payment_reconciliation_exceptions exposed';
  END IF;
  RAISE NOTICE 'PASS: 106 objects present; existing invoices marked sent from their own sent_at; table service-role only';

  -- 133: admin overdue rule present once, disabled; existing rule untouched.
  SELECT count(*) INTO n FROM public.workflow_notification_rules WHERE trigger_event = 'deadline.overdue' AND template_key = 'overdue_admin';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: overdue_admin rule count %', n; END IF;
  IF (SELECT enabled FROM public.workflow_notification_rules WHERE template_key = 'overdue_admin') THEN RAISE EXCEPTION 'FAIL: overdue_admin enabled'; END IF;
  IF NOT (SELECT enabled AND NOT send_to_admins FROM public.workflow_notification_rules WHERE template_key = 'overdue_employee') THEN
    RAISE EXCEPTION 'FAIL: existing overdue_employee rule changed';
  END IF;
  RAISE NOTICE 'PASS: send_to_admins added; overdue_admin seeded once and disabled';

  -- placement_ratings key column.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='placement_ratings' AND column_name='id')
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='placement_ratings' AND column_name='uid')
     OR (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'placement_ratings_pkey') <> 'PRIMARY KEY (id)' THEN
    RAISE EXCEPTION 'FAIL: placement_ratings key not renamed to id';
  END IF;
  RAISE NOTICE 'PASS: placement_ratings primary key column is id';

  -- 150: columns, superset status check, pricing exceptions table.
  SELECT string_agg(c, ',') INTO missing FROM unnest(ARRAY['sku','msrp_cents','lead_time_days','manufacturer_shipping_notes',
    'listing_warranty_summary','spec_sheet_url','brochure_url','video_url','dimensions_text','weight_lbs',
    'electrical_requirements','temperature_zone','payment_system_compatibility','software_compatibility','certifications']) c
   WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='machine_listings' AND column_name=c);
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: machine_listings missing %', missing; END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname='machine_listings_status_check') NOT LIKE '%draft%' THEN
    RAISE EXCEPTION 'FAIL: machine_listings_status_check not widened';
  END IF;
  IF (SELECT count(*) FROM public.machine_listings WHERE status = 'active') <> 7 THEN RAISE EXCEPTION 'FAIL: listings changed'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.machine_listing_pricing_exceptions'::regclass)
     OR has_table_privilege('anon', 'public.machine_listing_pricing_exceptions', 'SELECT')
     OR has_table_privilege('authenticated', 'public.machine_listing_pricing_exceptions', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: pricing exceptions exposed (RLS off or anon/authenticated privileges)';
  END IF;
  RAISE NOTICE 'PASS: 150 columns, widened status check, pricing exceptions RLS on and service-role only';

  -- 151: fulfillment columns with defaults on existing rows.
  IF (SELECT count(*) FROM public.machine_listing_purchases WHERE fulfillment_status = 'new' AND manufacturer_payout_status = 'pending'
        AND payment_settled_at IS NULL AND shipped_at IS NULL) <> 6 THEN
    RAISE EXCEPTION 'FAIL: 151 defaults not as expected';
  END IF;
  RAISE NOTICE 'PASS: 151 columns; existing purchases new/pending with both payout gates closed';

  -- 146, 043, 075, 078, 129, 140, coffee stripe columns.
  SELECT string_agg(x, ',') INTO missing FROM (VALUES
    ('placement_partners.dwolla_verification_status'), ('marketplace_payouts.dwolla_transfer_id'),
    ('sales_deals.immediate_need'), ('sales_goals.target_commission'), ('agreement_tokens.qb_invoice_id'),
    ('time_entries.workflow_id'), ('inventory_configuration.default_warehouse_id'),
    ('coffee_orders.stripe_checkout_session_id'), ('coffee_orders.stripe_payment_intent_id')) v(x)
   WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
                        AND table_name = split_part(x, '.', 1) AND column_name = split_part(x, '.', 2));
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'FAIL: columns missing %', missing; END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname='marketplace_payouts_status_check') NOT LIKE '%sent_to_dwolla%' THEN
    RAISE EXCEPTION 'FAIL: payouts status check not widened';
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'coffee_orders_status_check') IS DISTINCT FROM b.coffee_check THEN
    RAISE EXCEPTION 'FAIL: coffee_orders_status_check changed';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sales_goals WHERE target_commission IS DISTINCT FROM 0) THEN RAISE EXCEPTION 'FAIL: target_commission default'; END IF;
  IF EXISTS (SELECT 1 FROM public.placement_partners WHERE dwolla_verification_status <> 'unverified') THEN RAISE EXCEPTION 'FAIL: dwolla default'; END IF;
  RAISE NOTICE 'PASS: 043, 075, 078, 129, 140, 146 and coffee stripe columns present; coffee status check unchanged';

  -- 20260910: business plans, grants, touch function unchanged.
  IF to_regclass('public.commerce_business_plans') IS NULL THEN RAISE EXCEPTION 'FAIL: commerce_business_plans missing'; END IF;
  IF has_table_privilege('anon', 'public.commerce_business_plans', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.commerce_business_plans', 'SELECT')
     OR has_table_privilege('authenticated', 'public.commerce_business_plans', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: commerce_business_plans grants';
  END IF;
  IF (SELECT md5(pg_get_functiondef('public.touch_updated_at()'::regprocedure))) <> b.touch_md5 THEN
    RAISE EXCEPTION 'FAIL: touch_updated_at changed';
  END IF;
  RAISE NOTICE 'PASS: commerce_business_plans present, owner-select only, touch_updated_at unchanged';

  -- 20260918: private résumé bucket.
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'career-resumes' AND public = false) THEN
    RAISE EXCEPTION 'FAIL: career-resumes bucket';
  END IF;
  IF (SELECT count(*) FROM storage.buckets) <> 19 THEN RAISE EXCEPTION 'FAIL: bucket count'; END IF;
  RAISE NOTICE 'PASS: career-resumes bucket present and private';

  -- S4-01C.
  IF to_regclass('public.customer_journey_preferences') IS NULL
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.customer_journey_preferences'::regclass)
     OR has_table_privilege('anon', 'public.customer_journey_preferences', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: customer_journey_preferences';
  END IF;
  RAISE NOTICE 'PASS: customer_journey_preferences present, RLS on, no anon access';

  -- Every public table still has RLS.
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
   WHERE s.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity;
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: % public tables without RLS', n; END IF;
  RAISE NOTICE 'PASS: every public table has RLS';
END $$;

\echo 'HARNESS: all assertions passed'

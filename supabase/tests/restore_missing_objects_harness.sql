-- Verify 20270102100100 (constraints) and 20270102100200 (indexes, triggers) on
-- a stand-in with production's OLD constraints. THROWAWAY local Postgres only.
\set ON_ERROR_STOP on
CREATE TABLE public.sales_leads (id int PRIMARY KEY, state text,
  entity_type text CONSTRAINT sales_leads_entity_type_check CHECK (entity_type IN ('operator','location','machine_sales')));
CREATE TABLE public.sales_accounts (id int PRIMARY KEY,
  entity_type text CONSTRAINT sales_accounts_entity_type_check CHECK (entity_type IN ('operator','location','machine_sales')));
CREATE TABLE public.sales_documents (type text CONSTRAINT sales_documents_type_check CHECK (type IN ('order_pdf','contract','receipt')));
CREATE TABLE public.user_listings (status text CONSTRAINT user_listings_status_check
  CHECK (status IN ('active','sold','expired','removed','pending_verification')));
CREATE TABLE public.sales_deals (id int PRIMARY KEY, lead_id int CONSTRAINT sales_deals_lead_id_fkey REFERENCES public.sales_leads(id));
CREATE TABLE public.contractor_onboarding (step_data jsonb);
CREATE TABLE public.sales_call_lists (category text, assigned_to uuid);
CREATE TABLE public.workflow_templates (workflow_type text, active boolean, updated_at timestamptz);
CREATE TABLE public.workflow_template_stages (template_id int, stage_order int);
CREATE TABLE public.workflows (id int, customer_id int, company_id int, assigned_user_id int, workflow_type text, overall_status text,
  due_date date, completed_at timestamptz, cancelled_at timestamptz, agreement_id int, order_id int, updated_at timestamptz);
CREATE TABLE public.workflow_stages (workflow_id int, stage_order int, status text, updated_at timestamptz);
CREATE TABLE public.workflow_events (workflow_id int, created_at timestamptz, event_type text);
CREATE TABLE public.workflow_assignments (workflow_id int, user_id int, active boolean);
CREATE TABLE public.workflow_notes (workflow_id int, created_at timestamptz, visibility text, updated_at timestamptz);
CREATE TABLE public.workflow_shipments (workflow_id int, ship_date date, updated_at timestamptz);
CREATE TABLE public.workflow_order_items (workflow_id int, created_at timestamptz, external_order_id text, updated_at timestamptz);
CREATE TABLE public.workflow_notification_rules (trigger_event text, workflow_type text, enabled boolean, updated_at timestamptz);
CREATE TABLE public.workflow_notification_log (workflow_id int, sent_at timestamptz);
CREATE FUNCTION public.workflows_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS
  $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
INSERT INTO public.sales_leads VALUES (1, 'CO', 'operator');
INSERT INTO public.sales_deals VALUES (1, 1);
INSERT INTO public.sales_documents VALUES ('receipt');
INSERT INTO public.contractor_onboarding VALUES ('{"full_legal_name":"Synthetic","ica_accepted":true}');
INSERT INTO public.workflows (id, updated_at) VALUES (1, '2020-01-01');

-- BEFORE: production's failures are real here.
DO $$ BEGIN INSERT INTO public.sales_documents VALUES ('location_agreement'); RAISE EXCEPTION 'setup: not rejected';
EXCEPTION WHEN check_violation THEN NULL; END $$;
DO $$ BEGIN DELETE FROM public.sales_leads WHERE id = 1; RAISE EXCEPTION 'setup: not blocked';
EXCEPTION WHEN foreign_key_violation THEN NULL; END $$;

\ir ../migrations/20270102100100_restore_missing_constraints.sql
\ir ../migrations/20270102100100_restore_missing_constraints.sql
\ir ../migrations/20270102100200_restore_missing_indexes_and_triggers.sql
\ir ../migrations/20270102100200_restore_missing_indexes_and_triggers.sql

INSERT INTO public.sales_documents VALUES ('location_agreement'), ('esign');
INSERT INTO public.sales_leads VALUES (2, NULL, 'vending_maintenance'), (3, NULL, 'micromarket'), (4, NULL, NULL);
INSERT INTO public.sales_accounts VALUES (2, 'vending_maintenance'), (3, 'micromarket');
INSERT INTO public.user_listings VALUES ('pending_approval');
DELETE FROM public.sales_leads WHERE id = 1;
UPDATE public.workflows SET overall_status = 'x';
DO $$ BEGIN
  IF (SELECT count(*) FROM public.sales_deals WHERE lead_id IS NULL) <> 1 THEN RAISE EXCEPTION 'deal lost or still linked'; END IF;
  IF (SELECT updated_at FROM public.workflows) < '2021-01-01' THEN RAISE EXCEPTION 'touch trigger missing'; END IF;
  IF (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE 'idx\_%') <> 27 THEN RAISE EXCEPTION 'index count'; END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'trg\_workflow%\_touch') <> 7 THEN RAISE EXCEPTION 'trigger count'; END IF;
END $$;
-- Still strict where it should be.
DO $$ BEGIN INSERT INTO public.sales_documents VALUES ('bogus'); RAISE EXCEPTION 'bogus type accepted';
EXCEPTION WHEN check_violation THEN NULL; END $$;
DO $$ BEGIN INSERT INTO public.contractor_onboarding VALUES ('{"personal":{"bankAccount":"x"}}'); RAISE EXCEPTION 'nested PII accepted';
EXCEPTION WHEN check_violation THEN NULL; END $$;
SELECT 'restore missing objects: PASS';

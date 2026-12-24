-- Phase 0A — local harness for 20261101000100_phase0a_safe_lead_merge.sql
-- THROWAWAY local Postgres only. Synthetic rows only.
\set ON_ERROR_STOP on

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;

CREATE TABLE public.sales_leads (id uuid PRIMARY KEY, business_name text, email text);
CREATE TABLE public.lead_emails (id serial PRIMARY KEY, lead_id uuid NOT NULL REFERENCES public.sales_leads(id) ON DELETE CASCADE, body text);
CREATE TABLE public.sales_orders (id serial PRIMARY KEY, lead_id uuid REFERENCES public.sales_leads(id));
CREATE TABLE public.locations (id serial PRIMARY KEY, sales_lead_id uuid REFERENCES public.sales_leads(id));
CREATE TABLE public.no_id_table (lead_ref uuid REFERENCES public.sales_leads(id) ON DELETE SET NULL);

INSERT INTO public.sales_leads VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'Acme', 'keep@example.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'acme', 'dupe@example.test');
INSERT INTO public.lead_emails (lead_id, body) VALUES ('00000000-0000-0000-0000-0000000000a2', 'history 1'), ('00000000-0000-0000-0000-0000000000a2', 'history 2');
INSERT INTO public.sales_orders (lead_id) VALUES ('00000000-0000-0000-0000-0000000000a2');
INSERT INTO public.locations (sales_lead_id) VALUES ('00000000-0000-0000-0000-0000000000a2');
INSERT INTO public.no_id_table VALUES ('00000000-0000-0000-0000-0000000000a2');

\ir ../migrations/20261101000100_phase0a_safe_lead_merge.sql

-- invalid call aborts cleanly and changes nothing
DO $$ BEGIN
  PERFORM public.merge_duplicate_sales_lead('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000ff', NULL);
  RAISE EXCEPTION 'M0 missing duplicate should raise';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'M0%' THEN RAISE; END IF;
END $$;

SELECT public.merge_duplicate_sales_lead('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', NULL, 'harness');

DO $$ BEGIN
  IF (SELECT count(*) FROM public.lead_emails WHERE lead_id = '00000000-0000-0000-0000-0000000000a1') <> 2 THEN RAISE EXCEPTION 'M1 email history lost'; END IF;
  IF (SELECT count(*) FROM public.sales_orders WHERE lead_id = '00000000-0000-0000-0000-0000000000a1') <> 1 THEN RAISE EXCEPTION 'M2 order not repointed'; END IF;
  IF (SELECT count(*) FROM public.locations WHERE sales_lead_id = '00000000-0000-0000-0000-0000000000a1') <> 1 THEN RAISE EXCEPTION 'M3 location not repointed'; END IF;
  IF (SELECT count(*) FROM public.no_id_table WHERE lead_ref = '00000000-0000-0000-0000-0000000000a1') <> 1 THEN RAISE EXCEPTION 'M4 table without id not repointed'; END IF;
  IF EXISTS (SELECT 1 FROM public.sales_leads WHERE id = '00000000-0000-0000-0000-0000000000a2') THEN RAISE EXCEPTION 'M5 duplicate shell remains'; END IF;
  IF (SELECT absorbed_row_snapshot->>'email' FROM public.sales_lead_merges) <> 'dupe@example.test' THEN RAISE EXCEPTION 'M6 snapshot missing'; END IF;
  IF NOT (SELECT fk_swap_details ? 'lead_emails.lead_id' FROM public.sales_lead_merges) THEN RAISE EXCEPTION 'M7 swap details missing'; END IF;
END $$;

-- idempotent re-apply
\ir ../migrations/20261101000100_phase0a_safe_lead_merge.sql
SELECT 'PHASE0A LEAD MERGE HARNESS: ALL ASSERTIONS PASSED' AS result;

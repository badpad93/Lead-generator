-- Phase 0B (M5): verify 20261226000000_phase0b_close_public_rpc_and_views.sql
-- on a production-shaped stand-in (synthetic rows). THROWAWAY local Postgres only.
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;

-- production shape: RLS-protected base tables, owner-rights views, public grants
CREATE TABLE public.placement_contracts (id uuid PRIMARY KEY, title text, tier text, partner_payout numeric,
  market_state text, market_city text, machine_type text, contract_type text, locations_needed int,
  locations_filled int, deadline_at timestamptz, status text, notes text, created_at timestamptz DEFAULT now(),
  operator_id uuid);
CREATE TABLE public.placement_submissions (id uuid PRIMARY KEY, contract_id uuid REFERENCES public.placement_contracts(id),
  business_name text, address text, admin_status text);
ALTER TABLE public.placement_contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_submissions ENABLE ROW LEVEL SECURITY;
CREATE VIEW public.partner_visible_contracts AS
  SELECT id, title, tier, partner_payout, market_state, market_city, machine_type, contract_type, locations_needed,
         locations_filled, (locations_needed - locations_filled) AS slots_remaining, deadline_at, status, notes, created_at
  FROM public.placement_contracts c WHERE status = ANY (ARRAY['open','in_progress']);
CREATE VIEW public.operator_visible_submissions AS
  SELECT s.id, s.contract_id, s.business_name, s.address, s.admin_status, c.machine_type
  FROM public.placement_submissions s JOIN public.placement_contracts c ON c.id = s.contract_id;
CREATE TABLE public.sales_accounts (id uuid PRIMARY KEY, name text, merged_into uuid);
CREATE FUNCTION public.merge_sales_accounts(p_canonical_id uuid, p_absorbed_ids uuid[], p_merged_by uuid, p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN UPDATE sales_accounts SET merged_into = p_canonical_id WHERE id = ANY (p_absorbed_ids);
  RETURN jsonb_build_object('merged', cardinality(p_absorbed_ids)); END $$;
CREATE FUNCTION public.rollback_sales_account_merge(p_merge_id uuid, p_rolled_back_by uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN UPDATE sales_accounts SET merged_into = NULL WHERE merged_into = p_merge_id; RETURN '{}'::jsonb; END $$;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO PUBLIC, anon, authenticated, service_role;

INSERT INTO public.placement_contracts (id, title, partner_payout, locations_needed, locations_filled, status)
  VALUES ('c0000000-0000-0000-0000-000000000001','Synthetic contract',250,5,1,'open');
INSERT INTO public.placement_submissions VALUES ('d0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','Synthetic Biz','1 Test St','pending');
INSERT INTO public.sales_accounts VALUES ('e0000000-0000-0000-0000-000000000001','A',null), ('e0000000-0000-0000-0000-000000000002','B',null);

-- before: the exposure is real in this stand-in
SET ROLE anon;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.partner_visible_contracts) <> 1 THEN RAISE EXCEPTION 'setup: exposure not reproduced'; END IF;
END $$;
RESET ROLE;

\ir ../migrations/20261226000000_phase0b_close_public_rpc_and_views.sql
\ir ../migrations/20261226000000_phase0b_close_public_rpc_and_views.sql

-- after: guests and signed-in users are refused everywhere
DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    EXECUTE format('SET ROLE %I', r);
    BEGIN PERFORM 1 FROM public.partner_visible_contracts; RAISE EXCEPTION 'M5a: % can read partner_visible_contracts', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN UPDATE public.partner_visible_contracts SET partner_payout = 0; RAISE EXCEPTION 'M5b: % can modify contracts through the view', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM 1 FROM public.operator_visible_submissions; RAISE EXCEPTION 'M5c: % can read operator_visible_submissions', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM public.merge_sales_accounts('e0000000-0000-0000-0000-000000000001', ARRAY['e0000000-0000-0000-0000-000000000002']::uuid[], null, null);
      RAISE EXCEPTION 'M5d: % can merge sales accounts', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM public.rollback_sales_account_merge('e0000000-0000-0000-0000-000000000001', null);
      RAISE EXCEPTION 'M5e: % can roll back merges', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    RESET ROLE;
  END LOOP;
END $$;

-- the server (service role) keeps working
SET ROLE service_role;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.partner_visible_contracts) <> 1 THEN RAISE EXCEPTION 'M5f: server lost contract view'; END IF;
  IF (SELECT count(*) FROM public.operator_visible_submissions) <> 1 THEN RAISE EXCEPTION 'M5g: server lost submissions view'; END IF;
  PERFORM public.merge_sales_accounts('e0000000-0000-0000-0000-000000000001', ARRAY['e0000000-0000-0000-0000-000000000002']::uuid[], null, null);
  PERFORM public.rollback_sales_account_merge('e0000000-0000-0000-0000-000000000001', null);
END $$;
RESET ROLE;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.placement_contracts WHERE partner_payout = 250) <> 1
     OR (SELECT count(*) FROM public.sales_accounts) <> 2 THEN RAISE EXCEPTION 'M5h: rows changed'; END IF;
  IF NOT (SELECT 'security_invoker=true' = ANY (reloptions) FROM pg_class WHERE relname='partner_visible_contracts') THEN
    RAISE EXCEPTION 'M5i: view still runs with owner rights'; END IF;
END $$;
\echo 'PHASE0B PUBLIC RPC/VIEWS HARNESS (M5): ALL ASSERTIONS PASSED'

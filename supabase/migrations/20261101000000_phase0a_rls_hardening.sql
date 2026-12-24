-- Phase 0A — SEC-02 / SEC-06 / SEC-01 (DB layer) / SEC-03 (DB layer)
--
-- ADDITIVE, NON-DESTRUCTIVE. No rows are changed or deleted. Every
-- statement is idempotent (safe to re-run). The application reads and
-- writes these tables through the service role, which bypasses RLS, so
-- server-side features keep working. The browser client only reads its
-- own `profiles.role`, active `coffee_pricing_tiers`, public
-- `vending_requests` (realtime) and the `documents` storage bucket — all
-- still covered below or untouched.
--
-- DO NOT APPLY without the owner's review. Apply first to a preview /
-- branch database, run the verification queries at the bottom, then to
-- production. Rollback guidance: docs/platform-audit/PHASE-0A-DEPLOYMENT-PLAN.md
-- (rollback never re-creates a PUBLIC USING (true) policy).

BEGIN;

-- ---------------------------------------------------------------
-- 1. SEC-02: remove policies that granted PUBLIC (anon + authenticated)
--    full access because they had no `TO service_role` clause.
-- ---------------------------------------------------------------
DROP POLICY IF EXISTS "service_role_full_access_profiles" ON public.profiles;
DROP POLICY IF EXISTS "Service role full access" ON public.location_agreements;
DROP POLICY IF EXISTS "Service role full access" ON public.non_circumvention_agreements;
DROP POLICY IF EXISTS "service_role_full_access_time_entries" ON public.time_entries;

-- Replacement policies scoped to the service role (explicit, harmless:
-- the service role bypasses RLS regardless).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','location_agreements','non_circumvention_agreements','time_entries'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('DROP POLICY IF EXISTS "phase0a_service_role_all" ON public.%I', t);
      EXECUTE format(
        'CREATE POLICY "phase0a_service_role_all" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', t);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------
-- 2. SEC-03 (DB layer): profiles held bank/payout details and were
--    readable by anyone through "Public profiles are viewable by
--    everyone" (FOR SELECT USING (true)). Replace with owner-only read.
--    Public operator information is served by API routes with explicit
--    column allowlists (service role), not by direct table reads.
-- ---------------------------------------------------------------
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "phase0a_profiles_select_own" ON public.profiles;
CREATE POLICY "phase0a_profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);

-- Owner update stays possible (existing behaviour) but is scoped to the
-- authenticated role and guarded column-by-column by the trigger below.
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "phase0a_profiles_update_own" ON public.profiles;
CREATE POLICY "phase0a_profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- ---------------------------------------------------------------
-- 3. SEC-01 / SEC-09 (DB layer): privileged-column guard.
--    * New profiles created by the auth signup trigger (handle_new_user,
--      which copies user-supplied raw_user_meta_data->>'role') or by an
--      end-user JWT get their role clamped to a self-service value.
--    * End users (anon/authenticated JWT through PostgREST) may update
--      only basic contact fields on their own row. Role, approval
--      status, flags, payout/bank, billing and tenant columns can only
--      be changed by the service role (API routes) or direct SQL.
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.phase0a_profiles_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  claims_raw text := nullif(current_setting('request.jwt.claims', true), '');
  jwt_role   text := coalesce(
                       nullif(current_setting('request.jwt.claim.role', true), ''),
                       CASE WHEN claims_raw IS NULL THEN NULL ELSE claims_raw::json->>'role' END);
  end_user   boolean := jwt_role IN ('anon', 'authenticated');
  self_roles text[] := ARRAY['operator','locator','location_manager','requestor','customer'];
  safe_cols  text[] := ARRAY['full_name','company_name','phone','website','bio','address',
                             'city','state','zip','country','avatar_url','digest_opt_in',
                             'digest_frequency','updated_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF end_user OR session_user = 'supabase_auth_admin' THEN
      IF NEW.role IS NULL OR NOT (NEW.role = ANY (self_roles)) THEN
        NEW.role := 'operator';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF end_user THEN
    IF (to_jsonb(NEW) - safe_cols) IS DISTINCT FROM (to_jsonb(OLD) - safe_cols) THEN
      RAISE EXCEPTION 'profiles: only contact fields can be changed directly'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS phase0a_profiles_guard ON public.profiles;
CREATE TRIGGER phase0a_profiles_guard
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.phase0a_profiles_guard();

-- ---------------------------------------------------------------
-- 4. SEC-06: enable RLS (deny-by-default: no policy = no access for
--    anon/authenticated) on every public table that lacks it, and
--    revoke direct grants on tables that are only ever accessed by the
--    service role. Tables the browser legitimately reads already have
--    RLS with explicit policies and are not in the revoke list.
-- ---------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);
    EXCEPTION WHEN insufficient_privilege THEN
      -- extension-owned tables (e.g. spatial_ref_sys) are not ours to change
      RAISE NOTICE 'phase0a: skipped RLS on % (not owner)', r.relname;
    END;
  END LOOP;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'agreement_tokens','candidate_documents','candidates','coffee_applications',
    'coffee_cart_items','coffee_categories','coffee_order_items','coffee_orders',
    'coffee_pricing_proposal_activity_log','coffee_pricing_proposal_items',
    'coffee_pricing_proposals','coffee_products','document_templates','email_logs',
    'email_templates_v2','employee_documents','employees','esign_documents',
    'intake_leads','lead_emails','location_requests','locations',
    'machine_listing_purchases','market_leaders','market_members',
    'onboarding_pipelines','onboarding_steps','operator_digest_log',
    'order_activity_log','order_documents','pipeline_item_documents',
    'pipeline_items','pipeline_payments','pipeline_steps','pipelines',
    'sales_markets','sop_guidance','step_approvals','step_document_assignments',
    'step_documents','termination_logs','time_entries'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    END IF;
  END LOOP;
END $$;

COMMIT;

-- ---------------------------------------------------------------
-- Verification (read-only; run after applying):
--   -- no PUBLIC "allow everything" policies remain:
--   select tablename, policyname, roles, cmd, qual from pg_policies
--    where schemaname='public' and qual='true' and roles @> '{public}';
--   -- every public table has RLS:
--   select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
--    where n.nspname='public' and c.relkind in ('r','p') and not relrowsecurity;
--   -- guard trigger present:
--   select tgname from pg_trigger where tgname='phase0a_profiles_guard';
-- ---------------------------------------------------------------

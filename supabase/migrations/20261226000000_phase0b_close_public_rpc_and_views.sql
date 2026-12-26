-- Phase 0B finalization (M5): close public access to two sales-account
-- functions and two marketplace views.
--
-- Found on 2026-12-26 from production catalog metadata and the Supabase
-- security advisor (no customer rows read):
--   * merge_sales_accounts(...) and rollback_sales_account_merge(...) are
--     SECURITY DEFINER and executable by `anon` and `authenticated`, so they can
--     be called through the public REST endpoint with the public key.
--   * operator_visible_submissions and partner_visible_contracts are
--     owner-rights (security definer) views with full grants to `anon` and
--     `authenticated`, so they bypass row-level security for anyone.
--
-- The application calls all four only from server routes with the service
-- role (src/app/api/admin/sales-accounts/merge/**, src/app/api/operator/**,
-- src/app/api/marketplace/**), so removing public access changes no feature.
--
-- ADDITIVE, NON-DESTRUCTIVE, IDEMPOTENT: no rows are changed; only grants
-- and view options. Rollback: none needed for the app; never re-grant these
-- objects to anon/authenticated.
BEGIN;

DO $$
DECLARE f regprocedure;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    to_regprocedure('public.merge_sales_accounts(uuid, uuid[], uuid, text)'),
    to_regprocedure('public.rollback_sales_account_merge(uuid, uuid)')
  ] LOOP
    CONTINUE WHEN f IS NULL;
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
    END IF;
    -- owner-rights function: pin name resolution
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', f);
  END LOOP;
END $$;

DO $$
DECLARE v text;
BEGIN
  FOREACH v IN ARRAY ARRAY['operator_visible_submissions', 'partner_visible_contracts'] LOOP
    CONTINUE WHEN to_regclass('public.' || v) IS NULL;
    -- evaluate the underlying tables' row-level security as the caller
    EXECUTE format('ALTER VIEW public.%I SET (security_invoker = true)', v);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', v);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT SELECT ON public.%I TO service_role', v);
    END IF;
  END LOOP;
END $$;

COMMIT;

-- Verification (read-only, after applying): every row should read false.
--   select p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_call
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname in ('merge_sales_accounts','rollback_sales_account_merge');
--   select c, has_table_privilege('anon', 'public.' || c, 'SELECT') as anon_can_read
--     from unnest(array['operator_visible_submissions','partner_visible_contracts']) c;

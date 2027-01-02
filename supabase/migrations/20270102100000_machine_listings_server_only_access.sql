-- machine_listings: server-only access.
-- DRAFT, NOT APPLIED. Order: local harness, staging, then production (owner).
--
-- Found on 2027-01-01 from production catalog metadata (no rows read):
--   * machine_listings_select_public is USING (true), and anon/authenticated
--     hold full table grants. Anyone with the public key can read EVERY row in
--     EVERY status through the REST endpoint, including contact_email,
--     contact_phone, admin_notes, wholesale_price_cents and
--     manufacturer_shipping_notes.
--   * machine_listings_insert_own / _update_own only check created_by. A
--     signed-in user can create a listing already 'active', or approve, reprice
--     or un-sell their own, skipping admin review.
--   * machine_listings_delete_own lets a seller delete a listing directly,
--     bypassing the server routes.
--
-- The application reads and writes this table only from server code with the
-- service role (API routes, src/lib/**), which applies its own status filters
-- and field lists. Removing public access therefore changes no feature.
--
-- NO ROWS CHANGED, IDEMPOTENT: only policies and grants. The service role's
-- policy and grants are re-asserted, never removed.
--
-- Rollback, only if a browser-side reader turns out to exist. Do not restore
-- the old policies or a full-table grant; expose named columns of live rows:
--   GRANT SELECT (id, title, city, state, asking_price, status)
--     ON public.machine_listings TO anon, authenticated;
--   CREATE POLICY machine_listings_read_active ON public.machine_listings
--     FOR SELECT TO anon, authenticated USING (status = 'active');

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.machine_listings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS machine_listings_select_public ON public.machine_listings;
DROP POLICY IF EXISTS machine_listings_insert_own    ON public.machine_listings;
DROP POLICY IF EXISTS machine_listings_update_own    ON public.machine_listings;
DROP POLICY IF EXISTS machine_listings_delete_own    ON public.machine_listings;

REVOKE ALL ON public.machine_listings FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.machine_listings FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.machine_listings FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON public.machine_listings TO service_role;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
       WHERE schemaname = 'public' AND tablename = 'machine_listings'
         AND policyname = 'machine_listings_service_role_all'
    ) THEN
      CREATE POLICY machine_listings_service_role_all ON public.machine_listings
        FOR ALL TO service_role USING (true) WITH CHECK (true);
    END IF;
  END IF;
END $$;

COMMIT;

-- Verification (read-only, after applying).
-- Expect one policy, machine_listings_service_role_all:
--   select policyname, roles, cmd from pg_policies
--    where schemaname = 'public' and tablename = 'machine_listings';
-- Expect false on every row:
--   select r, p, has_table_privilege(r, 'public.machine_listings', p)
--     from unnest(array['anon','authenticated']) r,
--          unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p;

-- ============================================================================
-- Reconcile: lock down machine_listing_pricing_exceptions table privileges.
-- ============================================================================
-- 150_manufacturer_equipment.sql creates this table with RLS and a
-- service-role-only policy but does not revoke the default privileges
-- Supabase grants anon and authenticated on every new public table. RLS
-- already returns no rows to them; this removes the privileges too, matching
-- the Phase 0A posture. Only the service role (supabaseAdmin) uses the table.
--
-- Idempotent. Apply after 150.
-- ============================================================================

REVOKE ALL ON public.machine_listing_pricing_exceptions FROM anon, authenticated;

-- ============================================================================
-- Reconcile: sales markets tables (from 031_sales_markets.sql), production-safe.
-- ============================================================================
-- Production never received 031. Its first statement rewrote
-- profiles_role_check to the 7-role list from April 2026. The live check
-- (last rewritten by 180_profiles_role_customer.sql) allows 12 roles, and
-- existing customer, locator and placement_partner profiles would violate the
-- old list. So this file creates only the market tables and leaves
-- profiles_role_check alone.
--
-- Forward-only and idempotent: safe to run after 031 on a fresh database
-- (every statement is IF NOT EXISTS / no-op), and safe to run on production
-- where the tables do not exist yet.
--
-- Access: only the service role (API routes using supabaseAdmin) reads or
-- writes these tables. RLS is enabled with no policies, and anon /
-- authenticated privileges are revoked, matching the Phase 0A posture for
-- these three tables (20261101000000_phase0a_rls_hardening.sql listed them,
-- but they did not exist when it ran).
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.sales_markets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.market_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES public.sales_markets(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(market_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.market_leaders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES public.sales_markets(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(market_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_market_members_user ON public.market_members(user_id);
CREATE INDEX IF NOT EXISTS idx_market_members_market ON public.market_members(market_id);
CREATE INDEX IF NOT EXISTS idx_market_leaders_user ON public.market_leaders(user_id);
CREATE INDEX IF NOT EXISTS idx_market_leaders_market ON public.market_leaders(market_id);

ALTER TABLE public.sales_markets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_leaders ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sales_markets FROM anon, authenticated;
REVOKE ALL ON public.market_members FROM anon, authenticated;
REVOKE ALL ON public.market_leaders FROM anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- S4-01C: durable customer goal and journey preferences.
--
-- Personalization only. Nothing here grants a role, approval, capability
-- or entitlement; authorization stays on profiles, partner tables and the
-- capability resolver. One row per account, owned by that account.
--
-- Additive and idempotent: safe to run more than once. Code deployed
-- before this migration degrades gracefully (reads fall back to the
-- Sprint 2 interests in auth metadata; saving goals returns 503).
-- Rollback: see docs/s4-01c-customer-journeys.md (drop the table; no
-- other object depends on it).

CREATE TABLE IF NOT EXISTS public.customer_journey_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Active goals; array order is the customer's priority order.
  active_goals text[] NOT NULL DEFAULT '{}'::text[],
  primary_goal text,
  -- Goals the customer removed, kept so they can be reactivated.
  retired_goals text[] NOT NULL DEFAULT '{}'::text[],
  -- Informational milestones the customer marked done: { key: iso time }.
  acknowledged jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Optional steps the customer skipped: { "goal:step": iso time }.
  skipped jsonb NOT NULL DEFAULT '{}'::jsonb,
  checklist_dismissed_at timestamptz,
  personalization_skipped_at timestamptz,
  goals_updated_at timestamptz,
  -- Optimistic concurrency: writers update WHERE version = <read version>.
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_journey_preferences_goals_known CHECK (
    active_goals <@ ARRAY['start_business','grow_business','get_vending_services','purchase_equipment','obtain_financing',
                          'sell_equipment','become_locator','become_supplier','coffee_services','explore_platform']::text[]
    AND retired_goals <@ ARRAY['start_business','grow_business','get_vending_services','purchase_equipment','obtain_financing',
                               'sell_equipment','become_locator','become_supplier','coffee_services','explore_platform']::text[]
  ),
  CONSTRAINT customer_journey_preferences_goal_count CHECK (cardinality(active_goals) <= 10 AND cardinality(retired_goals) <= 10),
  CONSTRAINT customer_journey_preferences_primary_active CHECK (primary_goal IS NULL OR primary_goal = ANY (active_goals)),
  CONSTRAINT customer_journey_preferences_acknowledged_object CHECK (jsonb_typeof(acknowledged) = 'object'),
  CONSTRAINT customer_journey_preferences_skipped_object CHECK (jsonb_typeof(skipped) = 'object'),
  CONSTRAINT customer_journey_preferences_version_positive CHECK (version >= 1)
);

COMMENT ON TABLE public.customer_journey_preferences IS
  'S4-01C customer goals and journey preferences. Personalization only: never used for authorization.';

-- updated_at bookkeeping
CREATE OR REPLACE FUNCTION public.customer_journey_preferences_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS customer_journey_preferences_touch ON public.customer_journey_preferences;
CREATE TRIGGER customer_journey_preferences_touch
  BEFORE UPDATE ON public.customer_journey_preferences
  FOR EACH ROW EXECUTE FUNCTION public.customer_journey_preferences_touch();

-- Access: owners may read their own row. All writes go through the
-- server API (service role), which validates every change.
ALTER TABLE public.customer_journey_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.customer_journey_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.customer_journey_preferences TO authenticated;
GRANT ALL ON public.customer_journey_preferences TO service_role;
REVOKE ALL ON FUNCTION public.customer_journey_preferences_touch() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Owners read their journey preferences" ON public.customer_journey_preferences;
CREATE POLICY "Owners read their journey preferences" ON public.customer_journey_preferences
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

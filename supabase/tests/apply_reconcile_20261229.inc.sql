-- The 2026-12-29 production reconcile package, in apply order.
-- Paths are relative to the repository root (the harness runs psql there).
-- 031, 106 and 133 are NOT applied directly: their reconcile files replace them.
\i supabase/migrations/20250528_coffee_stripe.sql
\i supabase/migrations/043_deal_immediate_need.sql
\i supabase/migrations/075_goals_target_commission.sql
\i supabase/migrations/078_quickbooks_connection.sql
\i supabase/migrations/129_time_entries_workflow_link.sql
\i supabase/migrations/140_inventory_default_warehouse.sql
\i supabase/migrations/146_dwolla_payouts.sql
\i supabase/migrations/150_manufacturer_equipment.sql
\i supabase/migrations/151_manufacturer_fulfillment.sql
\i supabase/migrations/20260910000000_commerce_business_plans.sql
\i supabase/migrations/20260918000000_career_resumes_private_bucket.sql
\i supabase/migrations/20261229000000_s4_01c_customer_journey_preferences.sql
\i supabase/migrations/20261229100000_reconcile_sales_markets.sql
\i supabase/migrations/20261229100100_reconcile_financial_spine_phase2.sql
\i supabase/migrations/20261229100200_reconcile_workflow_admin_overdue_rule.sql
\i supabase/migrations/20261229100300_reconcile_placement_ratings_id.sql
\i supabase/migrations/20261229100400_reconcile_pricing_exceptions_grants.sql

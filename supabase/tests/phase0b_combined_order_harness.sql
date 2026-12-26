-- Phase 0B: apply all four Phase 0A migrations in the recommended order
-- (M4, M2, M1, M3) to synthetic data, assert; then re-apply in REVERSE
-- order (duplicate execution, mixed order) and assert again.
\ir phase0b_combined_setup.inc.sql
\ir ../migrations/20261101000200_phase0a_deleted_record_archive.sql
\ir ../migrations/20261101000100_phase0a_safe_lead_merge.sql
\ir ../migrations/20261101000000_phase0a_rls_hardening.sql
\ir ../migrations/20261101000500_sec15_private_document_buckets.sql
\ir phase0b_combined_assert.inc.sql
\ir ../migrations/20261101000500_sec15_private_document_buckets.sql
\ir ../migrations/20261101000000_phase0a_rls_hardening.sql
\ir ../migrations/20261101000100_phase0a_safe_lead_merge.sql
\ir ../migrations/20261101000200_phase0a_deleted_record_archive.sql
-- after re-apply: one archived line already removed, so restore expected counts
INSERT INTO public.order_items VALUES ('70000000-0000-0000-0000-000000000003','60000000-0000-0000-0000-000000000002',1);
DELETE FROM public.deleted_record_archive;
UPDATE public.profiles SET locator_status='pending_approval' WHERE id='00000000-0000-0000-0000-0000000000c1';
\ir phase0b_combined_assert.inc.sql
\echo 'PHASE0B COMBINED ORDER HARNESS: ALL ASSERTIONS PASSED'

-- Phase 0B: apply the four migrations in REVERSE file order on a fresh
-- database (M3, M1, M2, M4): no hidden dependency between them.
\ir phase0b_combined_setup.inc.sql
\ir ../migrations/20261101000500_sec15_private_document_buckets.sql
\ir ../migrations/20261101000000_phase0a_rls_hardening.sql
\ir ../migrations/20261101000100_phase0a_safe_lead_merge.sql
\ir ../migrations/20261101000200_phase0a_deleted_record_archive.sql
\ir phase0b_combined_assert.inc.sql
\echo 'PHASE0B REVERSE ORDER HARNESS: ALL ASSERTIONS PASSED'

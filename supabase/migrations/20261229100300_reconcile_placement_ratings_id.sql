-- ============================================================================
-- Reconcile: placement_ratings primary key column name.
-- ============================================================================
-- 101_marketplace_ratings.sql defines the key column as "id", and every
-- route that reads ratings selects "id". In production the column is named
-- "uid" (schema drift from a hand-applied change), so those reads fail.
-- Rename it back. The table held no rows when this was written, and no view,
-- rule or function depends on the column. The primary key constraint and
-- its index follow the rename automatically.
--
-- Idempotent: only renames when "uid" exists and "id" does not.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'placement_ratings' AND column_name = 'uid')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'placement_ratings' AND column_name = 'id') THEN
    ALTER TABLE public.placement_ratings RENAME COLUMN uid TO id;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

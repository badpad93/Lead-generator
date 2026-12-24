-- Phase 0A — TXN-03: recoverable deletes for financial records.
--
-- The remaining hard-delete paths on financial tables (draft sales orders,
-- order line items, payroll time entries, commission rules) now go through
-- archive_and_delete_record(): in ONE transaction it locks the row,
-- snapshots it together with every row that the delete would cascade-remove
-- or null out (recursively, from the catalog), records who deleted it and
-- why, and only then deletes. Nothing is lost: any deleted record can be
-- re-inserted from deleted_record_archive.
--
-- ADDITIVE and NON-DESTRUCTIVE: one new table, two functions. It deletes
-- nothing by itself and changes no existing table, policy or row.
-- Idempotent: safe to run more than once.
--
-- Rollback: leave it in place (it only adds capability). If it must be
-- removed, first deploy code that no longer calls it; dropping the function
-- while the code calls it makes those deletes fail safely (503), never
-- silently hard-delete.

BEGIN;

CREATE TABLE IF NOT EXISTS public.deleted_record_archive (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name  text NOT NULL,
  record_id   text NOT NULL,
  record      jsonb NOT NULL,
  related     jsonb NOT NULL DEFAULT '[]'::jsonb,
  deleted_by  uuid,
  reason      text,
  deleted_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deleted_record_archive_lookup
  ON public.deleted_record_archive (table_name, record_id);
CREATE INDEX IF NOT EXISTS idx_deleted_record_archive_at
  ON public.deleted_record_archive (deleted_at DESC);

ALTER TABLE public.deleted_record_archive ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS phase0a_service_role_all ON public.deleted_record_archive;
CREATE POLICY phase0a_service_role_all ON public.deleted_record_archive
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON public.deleted_record_archive FROM anon, authenticated;

-- Collect every row that references (p_table.p_col IN p_vals) through a
-- single-column foreign key whose ON DELETE action would remove or alter
-- it (CASCADE, SET NULL, SET DEFAULT). Recurses through CASCADE children.
CREATE OR REPLACE FUNCTION public.phase0a_collect_dependents(
  p_table text, p_col text, p_vals text[], p_depth int
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
DECLARE
  fk record;
  ref record;
  v_rows jsonb;
  v_child_vals text[];
  v_out jsonb := '[]'::jsonb;
BEGIN
  IF p_depth > 5 OR p_vals IS NULL OR cardinality(p_vals) = 0 THEN
    RETURN v_out;
  END IF;

  FOR fk IN
    SELECT cl.relname AS child_table, a.attname AS child_col, c.confdeltype AS action
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    JOIN pg_class pcl ON pcl.oid = c.confrelid
    JOIN pg_namespace pn ON pn.oid = pcl.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = c.confkey[1]
    WHERE c.contype = 'f'
      AND n.nspname = 'public' AND pn.nspname = 'public'
      AND pcl.relname = p_table AND pa.attname = p_col
      AND array_length(c.conkey, 1) = 1
      AND c.confdeltype IN ('c', 'n', 'd')
  LOOP
    EXECUTE format(
      'SELECT coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) FROM public.%I t WHERE t.%I::text = ANY($1)',
      fk.child_table, fk.child_col
    ) INTO v_rows USING p_vals;

    CONTINUE WHEN jsonb_array_length(v_rows) = 0;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'table', fk.child_table,
      'column', fk.child_col,
      'on_delete', CASE fk.action WHEN 'c' THEN 'cascade' WHEN 'n' THEN 'set null' ELSE 'set default' END,
      'rows', v_rows
    ));

    CONTINUE WHEN fk.action <> 'c';

    -- Cascade-deleted children may themselves be referenced: recurse on
    -- every column of the child that some foreign key points at.
    FOR ref IN
      SELECT DISTINCT pa2.attname AS col
      FROM pg_constraint c2
      JOIN pg_class cl2 ON cl2.oid = c2.confrelid
      JOIN pg_namespace n2 ON n2.oid = cl2.relnamespace
      JOIN pg_attribute pa2 ON pa2.attrelid = c2.confrelid AND pa2.attnum = c2.confkey[1]
      WHERE c2.contype = 'f' AND n2.nspname = 'public'
        AND cl2.relname = fk.child_table AND array_length(c2.confkey, 1) = 1
    LOOP
      EXECUTE format(
        'SELECT array_agg(t.%I::text) FROM public.%I t WHERE t.%I::text = ANY($1)',
        ref.col, fk.child_table, fk.child_col
      ) INTO v_child_vals USING p_vals;
      v_out := v_out || public.phase0a_collect_dependents(fk.child_table, ref.col, v_child_vals, p_depth + 1);
    END LOOP;
  END LOOP;

  RETURN v_out;
END;
$$;

-- Archive, then delete, one financial record. Returns the archive id, or
-- NULL when the record does not exist. Allowlisted tables only.
CREATE OR REPLACE FUNCTION public.archive_and_delete_record(
  p_table text, p_id uuid, p_actor uuid, p_reason text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_rec jsonb;
  v_related jsonb;
  v_docs jsonb;
  v_archive uuid;
BEGIN
  IF p_table NOT IN ('sales_orders', 'order_items', 'time_entries', 'commission_rules') THEN
    RAISE EXCEPTION 'archive_and_delete_record: table % is not allowed', p_table USING ERRCODE = '22023';
  END IF;

  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE t.id = $1 FOR UPDATE', p_table)
    INTO v_rec USING p_id;
  IF v_rec IS NULL THEN
    RETURN NULL;
  END IF;

  v_related := public.phase0a_collect_dependents(p_table, 'id', ARRAY[p_id::text], 1);

  -- sales_documents.order_id has no ON DELETE action, so the order delete
  -- route removed those rows first. They are archived here too.
  IF p_table = 'sales_orders' AND to_regclass('public.sales_documents') IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) INTO v_docs
    FROM public.sales_documents d WHERE d.order_id = p_id;
    IF jsonb_array_length(v_docs) > 0 THEN
      v_related := v_related || jsonb_build_array(jsonb_build_object(
        'table', 'sales_documents', 'column', 'order_id', 'on_delete', 'deleted with order', 'rows', v_docs));
      DELETE FROM public.sales_documents WHERE order_id = p_id;
    END IF;
  END IF;

  INSERT INTO public.deleted_record_archive (table_name, record_id, record, related, deleted_by, reason)
  VALUES (p_table, p_id::text, v_rec, v_related, p_actor, p_reason)
  RETURNING id INTO v_archive;

  EXECUTE format('DELETE FROM public.%I WHERE id = $1', p_table) USING p_id;
  RETURN v_archive;
END;
$$;

REVOKE ALL ON FUNCTION public.phase0a_collect_dependents(text, text, text[], int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.archive_and_delete_record(text, uuid, uuid, text) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.archive_and_delete_record(text, uuid, uuid, text) FROM anon, authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.archive_and_delete_record(text, uuid, uuid, text) TO service_role;
  END IF;
END $$;

COMMIT;

-- Verification (read-only):
--   SELECT proname, prosecdef FROM pg_proc WHERE proname IN ('archive_and_delete_record','phase0a_collect_dependents');
--   SELECT has_function_privilege('anon', 'public.archive_and_delete_record(text,uuid,uuid,text)', 'EXECUTE');  -- expect false
--   SELECT count(*) FROM public.deleted_record_archive;

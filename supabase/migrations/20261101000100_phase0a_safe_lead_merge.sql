-- Phase 0A — TXN-03: atomic, recoverable duplicate-lead merge.
--
-- Replaces the old /api/admin/dedup-leads behaviour (sequential FK
-- updates with no error checks, a partial list of referencing tables,
-- then a hard DELETE that cascaded away lead_emails / activity history).
--
-- ADDITIVE: one new audit table + one function. Nothing is changed
-- until an admin runs the dedup action. Each merge:
--   * runs in a single transaction (any failure rolls the whole merge back),
--   * discovers EVERY foreign key that points at sales_leads from the
--     live catalog (so no referencing table is missed — including the
--     ON DELETE CASCADE ones) and repoints those rows to the kept lead,
--   * stores a full snapshot of the duplicate row and the exact rows
--     repointed, so the merge can be audited and reversed,
--   * only then removes the now-empty duplicate row.
-- Mirrors the existing sales_account_merges pattern (migration 136).

CREATE TABLE IF NOT EXISTS public.sales_lead_merges (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kept_lead_id      uuid NOT NULL,
  absorbed_lead_id  uuid NOT NULL,
  absorbed_row_snapshot jsonb NOT NULL,
  fk_swap_details   jsonb NOT NULL DEFAULT '{}'::jsonb,
  merged_by         uuid,
  merged_at         timestamptz NOT NULL DEFAULT now(),
  notes             text
);
CREATE INDEX IF NOT EXISTS idx_sales_lead_merges_kept ON public.sales_lead_merges (kept_lead_id);
CREATE INDEX IF NOT EXISTS idx_sales_lead_merges_absorbed ON public.sales_lead_merges (absorbed_lead_id);

ALTER TABLE public.sales_lead_merges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sales_lead_merges_service_role ON public.sales_lead_merges;
CREATE POLICY sales_lead_merges_service_role ON public.sales_lead_merges
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON public.sales_lead_merges FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.merge_duplicate_sales_lead(
  p_keep_id   uuid,
  p_dupe_id   uuid,
  p_merged_by uuid,
  p_notes     text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_snapshot jsonb;
  v_details  jsonb := '{}'::jsonb;
  v_ids      jsonb;
  v_merge_id uuid;
  fk record;
BEGIN
  IF p_keep_id IS NULL OR p_dupe_id IS NULL OR p_keep_id = p_dupe_id THEN
    RAISE EXCEPTION 'merge_duplicate_sales_lead: invalid ids';
  END IF;
  PERFORM 1 FROM public.sales_leads WHERE id = p_keep_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'kept lead % not found', p_keep_id; END IF;
  SELECT to_jsonb(l) INTO v_snapshot FROM public.sales_leads l WHERE id = p_dupe_id FOR UPDATE;
  IF v_snapshot IS NULL THEN RAISE EXCEPTION 'duplicate lead % not found', p_dupe_id; END IF;

  FOR fk IN
    SELECT c.conrelid::regclass AS tbl, a.attname AS col
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.confrelid = 'public.sales_leads'::regclass
      AND array_length(c.conkey, 1) = 1
  LOOP
    EXECUTE format(
      'WITH u AS (UPDATE %s AS t SET %I = $1 WHERE t.%I = $2 RETURNING to_jsonb(t)->>''id'' AS id)
       SELECT coalesce(jsonb_agg(id), ''[]''::jsonb) FROM u',
      fk.tbl, fk.col, fk.col)
    INTO v_ids USING p_keep_id, p_dupe_id;
    IF jsonb_array_length(v_ids) > 0 THEN
      v_details := v_details || jsonb_build_object(fk.tbl::text || '.' || fk.col, v_ids);
    END IF;
  END LOOP;

  INSERT INTO public.sales_lead_merges (kept_lead_id, absorbed_lead_id, absorbed_row_snapshot, fk_swap_details, merged_by, notes)
  VALUES (p_keep_id, p_dupe_id, v_snapshot, v_details, p_merged_by, p_notes)
  RETURNING id INTO v_merge_id;

  -- Nothing references the duplicate any more, so this removes only the
  -- empty shell; its full content is preserved in absorbed_row_snapshot.
  DELETE FROM public.sales_leads WHERE id = p_dupe_id;

  RETURN jsonb_build_object('merge_id', v_merge_id, 'repointed', v_details);
END;
$$;

REVOKE ALL ON FUNCTION public.merge_duplicate_sales_lead(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_sales_lead(uuid, uuid, uuid, text) TO service_role;

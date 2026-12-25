-- Phase 0A — local harness for 20261101000200_phase0a_deleted_record_archive.sql
-- THROWAWAY local Postgres only, synthetic rows.
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE public.sales_orders (id uuid PRIMARY KEY, order_number text, total numeric);
CREATE TABLE public.order_items (id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE, name text, price numeric);
CREATE TABLE public.order_item_notes (id uuid PRIMARY KEY, item_id uuid REFERENCES public.order_items(id) ON DELETE CASCADE, note text);
CREATE TABLE public.invoices (id uuid PRIMARY KEY, order_id uuid REFERENCES public.sales_orders(id) ON DELETE SET NULL, amount numeric);
CREATE TABLE public.sales_documents (id uuid PRIMARY KEY, order_id uuid REFERENCES public.sales_orders(id), file_url text);
CREATE TABLE public.time_entries (id uuid PRIMARY KEY, hours numeric);
CREATE TABLE public.leads_other (id uuid PRIMARY KEY);
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

\ir ../migrations/20261101000200_phase0a_deleted_record_archive.sql

INSERT INTO public.sales_orders VALUES ('00000000-0000-0000-0000-00000000000a', 'SO-1', 300);
INSERT INTO public.order_items VALUES ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000000a','Machine',200),
                                      ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-00000000000a','Install',100);
INSERT INTO public.order_item_notes VALUES ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000b1','grandchild');
INSERT INTO public.invoices VALUES ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-00000000000a',300);
INSERT INTO public.sales_documents VALUES ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-00000000000a','orders/x.html');
INSERT INTO public.time_entries VALUES ('00000000-0000-0000-0000-0000000000f1', 8);

-- X1: anon / authenticated cannot execute
SET ROLE anon;
DO $$ BEGIN
  PERFORM public.archive_and_delete_record('time_entries','00000000-0000-0000-0000-0000000000f1',NULL,'x');
  RAISE EXCEPTION 'X1 anon executed archive_and_delete_record';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

SET ROLE service_role;
-- X2: non-allowlisted table refused
DO $$ BEGIN
  PERFORM public.archive_and_delete_record('leads_other', gen_random_uuid(), NULL, 'x');
  RAISE EXCEPTION 'X2 non-allowlisted table accepted';
EXCEPTION WHEN invalid_parameter_value THEN NULL; END $$;
-- X3: missing record → NULL, nothing archived
DO $$ BEGIN
  IF public.archive_and_delete_record('time_entries', gen_random_uuid(), NULL, 'x') IS NOT NULL THEN RAISE EXCEPTION 'X3 missing record returned an archive id'; END IF;
END $$;
-- X4: order delete archives order + cascade children + grandchildren + set-null refs + documents
SELECT public.archive_and_delete_record('sales_orders','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000099','draft cleanup') AS archive_id \gset
RESET ROLE;
DO $$
DECLARE a record; tables text[];
BEGIN
  SELECT * INTO a FROM public.deleted_record_archive WHERE record_id='00000000-0000-0000-0000-00000000000a';
  IF a IS NULL THEN RAISE EXCEPTION 'X4 no archive row'; END IF;
  IF a.record->>'order_number' <> 'SO-1' OR a.reason <> 'draft cleanup' OR a.deleted_by IS NULL THEN RAISE EXCEPTION 'X4 archive row incomplete'; END IF;
  SELECT array_agg(e->>'table' ORDER BY e->>'table') INTO tables FROM jsonb_array_elements(a.related) e;
  IF tables <> ARRAY['invoices','order_item_notes','order_items','sales_documents'] THEN RAISE EXCEPTION 'X4 related tables wrong: %', tables; END IF;
  IF (SELECT jsonb_array_length(e->'rows') FROM jsonb_array_elements(a.related) e WHERE e->>'table'='order_items') <> 2 THEN RAISE EXCEPTION 'X4 items not all archived'; END IF;
  IF EXISTS (SELECT 1 FROM public.sales_orders) OR EXISTS (SELECT 1 FROM public.order_items) OR EXISTS (SELECT 1 FROM public.order_item_notes) OR EXISTS (SELECT 1 FROM public.sales_documents) THEN RAISE EXCEPTION 'X4 rows not deleted'; END IF;
  IF (SELECT order_id FROM public.invoices) IS NOT NULL THEN RAISE EXCEPTION 'X4 invoice not set null'; END IF;
END $$;
-- X5: everything can be restored from the archive
DO $$
DECLARE a record; e jsonb;
BEGIN
  SELECT * INTO a FROM public.deleted_record_archive WHERE record_id='00000000-0000-0000-0000-00000000000a';
  INSERT INTO public.sales_orders SELECT * FROM jsonb_populate_record(NULL::public.sales_orders, a.record);
  FOR e IN SELECT * FROM jsonb_array_elements(a.related) ORDER BY CASE value->>'table' WHEN 'order_items' THEN 1 WHEN 'order_item_notes' THEN 2 ELSE 3 END LOOP
    IF e->>'table' = 'order_items' THEN INSERT INTO public.order_items SELECT * FROM jsonb_populate_recordset(NULL::public.order_items, e->'rows'); END IF;
    IF e->>'table' = 'order_item_notes' THEN INSERT INTO public.order_item_notes SELECT * FROM jsonb_populate_recordset(NULL::public.order_item_notes, e->'rows'); END IF;
    IF e->>'table' = 'sales_documents' THEN INSERT INTO public.sales_documents SELECT * FROM jsonb_populate_recordset(NULL::public.sales_documents, e->'rows'); END IF;
    IF e->>'table' = 'invoices' THEN UPDATE public.invoices i SET order_id = (r->>'order_id')::uuid FROM jsonb_array_elements(e->'rows') r WHERE i.id = (r->>'id')::uuid; END IF;
  END LOOP;
  IF (SELECT sum(price) FROM public.order_items) <> 300 OR (SELECT order_id FROM public.invoices) IS NULL OR NOT EXISTS (SELECT 1 FROM public.order_item_notes) THEN RAISE EXCEPTION 'X5 restore incomplete'; END IF;
END $$;
-- X6: single line item delete archives the item (and its note) only
SET ROLE service_role;
SELECT public.archive_and_delete_record('order_items','00000000-0000-0000-0000-0000000000b1',NULL,'line removed') IS NOT NULL AS ok \gset
RESET ROLE;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.order_items) <> 1 OR NOT EXISTS (SELECT 1 FROM public.sales_orders) THEN RAISE EXCEPTION 'X6 wrong rows deleted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.deleted_record_archive WHERE table_name='order_items' AND related::text LIKE '%grandchild%') THEN RAISE EXCEPTION 'X6 note not archived'; END IF;
END $$;
-- X7: archive table not readable by anon/authenticated
SET ROLE authenticated;
DO $$ BEGIN
  PERFORM 1 FROM public.deleted_record_archive;
  RAISE EXCEPTION 'X7 authenticated can read the archive';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;
-- X8: idempotent re-apply
\ir ../migrations/20261101000200_phase0a_deleted_record_archive.sql
SELECT 'PHASE0A DELETE ARCHIVE HARNESS: ALL ASSERTIONS PASSED' AS result;

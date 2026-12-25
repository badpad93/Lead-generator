-- Phase 0B: assertions after the four migrations have been applied (any order).
\set ON_ERROR_STOP on
RESET ROLE;
DO $$
DECLARE
  counts text;
BEGIN
  -- Data preservation: every synthetic row is still present.
  SELECT format('%s/%s/%s/%s/%s/%s/%s/%s/%s/%s/%s',
    (SELECT count(*) FROM public.profiles), (SELECT count(*) FROM public.location_agreements),
    (SELECT count(*) FROM public.non_circumvention_agreements), (SELECT count(*) FROM public.time_entries),
    (SELECT count(*) FROM public.commission_rules), (SELECT count(*) FROM public.sales_leads),
    (SELECT count(*) FROM public.sales_orders), (SELECT count(*) FROM public.order_items),
    (SELECT count(*) FROM public.sales_documents), (SELECT count(*) FROM storage.objects),
    (SELECT count(*) FROM storage.buckets)) INTO counts;
  IF counts <> '3/1/1/2/1/2/2/3/1/2/3' THEN RAISE EXCEPTION 'C1 data not preserved: %', counts; END IF;

  -- Every defensive object present.
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='profiles' AND policyname='phase0a_profiles_select_own') THEN RAISE EXCEPTION 'C2 M1 select policy missing'; END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename='profiles' AND policyname='Public profiles are viewable by everyone') THEN RAISE EXCEPTION 'C2 old public profile policy still present'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='phase0a_profiles_guard') THEN RAISE EXCEPTION 'C2 M1 guard missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname='merge_duplicate_sales_lead') THEN RAISE EXCEPTION 'C3 M2 missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname='archive_and_delete_record') THEN RAISE EXCEPTION 'C4 M4 missing'; END IF;
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id IN ('sales-documents','document-templates') AND public) THEN RAISE EXCEPTION 'C5 M3 buckets still public'; END IF;
  -- Exactly one copy of each function (re-runs replace, never duplicate).
  IF (SELECT count(*) FROM pg_proc WHERE proname='archive_and_delete_record') <> 1 THEN RAISE EXCEPTION 'C6 duplicate archive function'; END IF;
  IF (SELECT count(*) FROM pg_policies WHERE tablename='profiles' AND policyname LIKE 'phase0a_%') <> 3 THEN RAISE EXCEPTION 'C6 unexpected profiles policy count'; END IF;
END $$;

-- App compatibility: the server (service role) can still change protected
-- profile fields and run the recoverable delete.
SET ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
UPDATE public.profiles SET locator_status='approved' WHERE id='00000000-0000-0000-0000-0000000000c1';
DO $$ BEGIN
  IF (SELECT locator_status FROM public.profiles WHERE id='00000000-0000-0000-0000-0000000000c1') <> 'approved' THEN RAISE EXCEPTION 'C7 server profile write refused'; END IF;
END $$;
SELECT public.archive_and_delete_record('order_items','70000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-0000000000a1'::uuid,'synthetic line removal');
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.order_items WHERE id='70000000-0000-0000-0000-000000000003') THEN RAISE EXCEPTION 'C8 line not removed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.deleted_record_archive WHERE record_id='70000000-0000-0000-0000-000000000003') THEN RAISE EXCEPTION 'C8 line not archived'; END IF;
END $$;
RESET ROLE;

-- A signed-in user cannot raise their own role (M1 guard), and cannot read others.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000b1"}',false);
DO $$ BEGIN
  BEGIN
    UPDATE public.profiles SET role='admin' WHERE id='00000000-0000-0000-0000-0000000000b1';
    RAISE EXCEPTION 'C9 role change was not refused';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;  -- the M1 guard's refusal (42501) is the expected outcome
  END;
  IF (SELECT count(*) FROM public.profiles) <> 1 THEN RAISE EXCEPTION 'C9 user can read other profiles'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF (SELECT role FROM public.profiles WHERE id='00000000-0000-0000-0000-0000000000b1') <> 'operator' THEN RAISE EXCEPTION 'C9 user raised own role'; END IF;
END $$;
-- Leave no simulated request identity behind for later statements.
SELECT set_config('request.jwt.claims', '', false);

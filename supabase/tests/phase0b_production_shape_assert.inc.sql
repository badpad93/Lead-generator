-- Assertions for phase0b_production_shape_harness.sql (synthetic data only).
\set ON_ERROR_STOP on
GRANT USAGE ON SCHEMA auth, public TO supabase_auth_admin;

-- P1. Existing accounts preserved: every profile row unchanged by the migrations.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.zz_profile_snapshot s LEFT JOIN public.profiles p ON p.id = s.id
             WHERE p.id IS NULL OR md5(to_jsonb(p)::text) <> s.h)
     OR (SELECT count(*) FROM public.profiles) <> (SELECT count(*) FROM public.zz_profile_snapshot) THEN
    RAISE EXCEPTION 'P1: an existing profile was changed or lost';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='profiles' AND policyname='phase0a_profiles_select_own')
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND roles @> '{public}' AND (qual='true' OR with_check='true')
                AND tablename IN ('profiles','location_agreements','non_circumvention_agreements','time_entries')) THEN
    RAISE EXCEPTION 'P1b: public allow-all policies still present on protected tables';
  END IF;
END $$;

-- P2. Guest (anon): no profiles, no agreements, no time entries; public catalog still readable.
SET ROLE anon; SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.profiles) <> 0 THEN RAISE EXCEPTION 'P2a: anon can read profiles'; END IF;
  IF (SELECT count(*) FROM public.location_agreements) <> 0 THEN RAISE EXCEPTION 'P2b: anon can read location agreements'; END IF;
  IF (SELECT count(*) FROM public.non_circumvention_agreements) <> 0 THEN RAISE EXCEPTION 'P2c: anon can read NCAs'; END IF;
  IF (SELECT count(*) FROM public.machine_listings) <> 1 THEN RAISE EXCEPTION 'P2d: public catalog no longer readable'; END IF;
  BEGIN PERFORM 1 FROM public.time_entries; RAISE EXCEPTION 'P2e: anon can read time entries';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id IN ('sales-documents','document-templates','documents')) <> 0 THEN
    RAISE EXCEPTION 'P2f: anon can list business documents'; END IF;
END $$;
RESET ROLE;

-- P3. Customer (operator): reads only own profile; contact fields editable; protected fields refused.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000b1"}', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.profiles) <> 1
     OR (SELECT id FROM public.profiles) <> '00000000-0000-0000-0000-0000000000b1' THEN
    RAISE EXCEPTION 'P3a: customer sees profiles other than their own'; END IF;
  UPDATE public.profiles SET phone = '555-0199' WHERE id = '00000000-0000-0000-0000-0000000000b1';
  IF NOT FOUND THEN RAISE EXCEPTION 'P3b: customer cannot edit own contact field'; END IF;
  UPDATE public.profiles SET phone = '555-0199' WHERE id = '00000000-0000-0000-0000-0000000000a1';
  IF FOUND THEN RAISE EXCEPTION 'P3c: customer edited another profile'; END IF;
  BEGIN UPDATE public.profiles SET role='admin' WHERE id='00000000-0000-0000-0000-0000000000b1';
    RAISE EXCEPTION 'P3d: customer made themselves admin';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.profiles SET payout_email='x@example.test' WHERE id='00000000-0000-0000-0000-0000000000b1';
    RAISE EXCEPTION 'P3e: customer changed payout details directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.profiles SET featured=false WHERE id='00000000-0000-0000-0000-0000000000b1';
    RAISE EXCEPTION 'P3f: customer changed featured flag';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO storage.objects (bucket_id, name) VALUES ('sales-documents','x.pdf');
    RAISE EXCEPTION 'P3g: customer uploaded into sales-documents';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO storage.objects (bucket_id, name) VALUES ('document-templates','x.docx');
    RAISE EXCEPTION 'P3h: customer uploaded a template';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- P4. Pending locator reads own status (dashboard banner) and cannot approve themselves.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000c1"}', false);
DO $$ BEGIN
  IF (SELECT locator_status FROM public.profiles) <> 'pending_approval' THEN RAISE EXCEPTION 'P4a: locator cannot read own status'; END IF;
  BEGIN UPDATE public.profiles SET locator_status='approved' WHERE id='00000000-0000-0000-0000-0000000000c1';
    RAISE EXCEPTION 'P4b: locator approved themselves';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- P5. Sales rep: own profile only; may upload sales documents and read the documents bucket.
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000d1"}', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.profiles) <> 1 THEN RAISE EXCEPTION 'P5a: rep sees other profiles'; END IF;
  INSERT INTO storage.objects (bucket_id, name) VALUES ('sales-documents','contracts/rep.pdf');
  IF (SELECT count(*) FROM storage.objects WHERE bucket_id='documents') <> 1 THEN RAISE EXCEPTION 'P5b: rep cannot see documents bucket'; END IF;
END $$;
RESET ROLE;

-- P6. Administrative access (server routes use the service role): approve a locator,
--     assign a placement partner, protected-field changes, featured limit still enforced.
SET ROLE service_role; SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false);
DO $$ BEGIN
  UPDATE public.profiles SET locator_status='approved' WHERE id='00000000-0000-0000-0000-0000000000c1';
  UPDATE public.profiles SET role='placement_partner' WHERE id='00000000-0000-0000-0000-0000000000b4';
  UPDATE public.profiles SET payout_email='new-payout@example.test' WHERE id='00000000-0000-0000-0000-0000000000b1';
  IF (SELECT count(*) FROM public.profiles) <> 8 THEN RAISE EXCEPTION 'P6a: service role cannot see all profiles'; END IF;
  UPDATE public.profiles SET role='operator' WHERE id='00000000-0000-0000-0000-0000000000b4';
  BEGIN UPDATE public.profiles SET featured=true WHERE id='00000000-0000-0000-0000-0000000000b4';
    RAISE EXCEPTION 'P6b: featured-operator limit trigger no longer enforced';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Maximum 3 featured%' THEN RAISE; END IF;
  END;
  UPDATE public.profiles SET locator_status='pending_approval' WHERE id='00000000-0000-0000-0000-0000000000c1';
END $$;
RESET ROLE;

-- P7. Registration through the auth service (production handle_new_user): self-service
--     roles kept, privileged roles requested in signup metadata clamped to operator.
SET SESSION AUTHORIZATION supabase_auth_admin;
INSERT INTO auth.users VALUES
  ('b0000000-0000-0000-0000-000000000001','new-op@example.test','{"role":"operator"}',null),
  ('b0000000-0000-0000-0000-000000000002','new-loc@example.test','{"role":"locator"}',null),
  ('b0000000-0000-0000-0000-000000000003','attacker@example.test','{"role":"admin"}',null),
  ('b0000000-0000-0000-0000-000000000004','attacker2@example.test','{"role":"director_of_sales"}',null),
  ('b0000000-0000-0000-0000-000000000005','new-req@example.test','{"role":"requestor"}',now());
RESET SESSION AUTHORIZATION;
DO $$ BEGIN
  IF (SELECT role FROM public.profiles WHERE id='b0000000-0000-0000-0000-000000000001') <> 'operator'
     OR (SELECT role FROM public.profiles WHERE id='b0000000-0000-0000-0000-000000000002') <> 'locator'
     OR (SELECT role FROM public.profiles WHERE id='b0000000-0000-0000-0000-000000000005') <> 'requestor' THEN
    RAISE EXCEPTION 'P7a: self-service signup roles not preserved'; END IF;
  IF (SELECT role FROM public.profiles WHERE id='b0000000-0000-0000-0000-000000000003') <> 'operator'
     OR (SELECT role FROM public.profiles WHERE id='b0000000-0000-0000-0000-000000000004') <> 'operator' THEN
    RAISE EXCEPTION 'P7b: privileged role accepted from signup metadata'; END IF;
  DELETE FROM public.profiles WHERE id::text LIKE 'b0000000-%';
  DELETE FROM auth.users;
END $$;

-- P8. Storage: business-document buckets private; public media bucket untouched.
DO $$ BEGIN
  IF (SELECT public FROM storage.buckets WHERE id='sales-documents')
     OR (SELECT public FROM storage.buckets WHERE id='document-templates') THEN RAISE EXCEPTION 'P8a: document bucket still public'; END IF;
  IF NOT (SELECT public FROM storage.buckets WHERE id='documents')
     OR NOT (SELECT public FROM storage.buckets WHERE id='profile-media') THEN RAISE EXCEPTION 'P8b: public media bucket changed'; END IF;
  IF (SELECT count(*) FROM storage.objects) <> 4 THEN RAISE EXCEPTION 'P8c: storage objects lost'; END IF;
END $$;

-- P9. Financial record preservation (M4): order with items and a document is archived, then removed.
SET ROLE service_role; SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false);
DO $$ DECLARE a uuid; r jsonb; BEGIN
  a := public.archive_and_delete_record('sales_orders','60000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-0000000000a1','synthetic draft cleanup');
  SELECT related INTO r FROM public.deleted_record_archive WHERE id = a;
  IF a IS NULL OR jsonb_array_length(r) <> 2 THEN RAISE EXCEPTION 'P9a: order archive missing related rows: %', r; END IF;
  IF EXISTS (SELECT 1 FROM public.sales_orders WHERE id='60000000-0000-0000-0000-000000000001')
     OR EXISTS (SELECT 1 FROM public.order_items WHERE order_id='60000000-0000-0000-0000-000000000001') THEN
    RAISE EXCEPTION 'P9b: order not removed after archiving'; END IF;
  PERFORM public.archive_and_delete_record('order_items','70000000-0000-0000-0000-000000000003',
        '00000000-0000-0000-0000-0000000000a1','synthetic line removal');
  IF (SELECT count(*) FROM public.deleted_record_archive) <> 2 THEN RAISE EXCEPTION 'P9c: archive count'; END IF;
  IF (SELECT count(*) FROM public.sales_orders) <> 2 OR (SELECT count(*) FROM public.commission_rules) <> 2 THEN
    RAISE EXCEPTION 'P9d: unrelated financial rows changed'; END IF;
  BEGIN PERFORM public.archive_and_delete_record('profiles','00000000-0000-0000-0000-0000000000b1', null, 'x');
    RAISE EXCEPTION 'P9e: archive function accepted a non-allowed table';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000a1"}', false);
DO $$ BEGIN
  BEGIN PERFORM public.archive_and_delete_record('commission_rules','40000000-0000-0000-0000-000000000001', null, 'x');
    RAISE EXCEPTION 'P9f: end user can call the archive-and-delete function';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM public.deleted_record_archive; RAISE EXCEPTION 'P9g: end user can read the archive';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- P10. Recovery: an archived record can be restored from its snapshot by an administrator.
DO $$ DECLARE rec jsonb; BEGIN
  SELECT record INTO rec FROM public.deleted_record_archive WHERE table_name='order_items';
  INSERT INTO public.order_items SELECT * FROM jsonb_populate_record(null::public.order_items, rec);
  IF NOT EXISTS (SELECT 1 FROM public.order_items WHERE id='70000000-0000-0000-0000-000000000003') THEN
    RAISE EXCEPTION 'P10: restore from archive failed'; END IF;
END $$;

-- P11. Duplicate lead merge (M2) across every production foreign key.
SET ROLE service_role; SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false);
DO $$ DECLARE res jsonb; BEGIN
  res := public.merge_duplicate_sales_lead('50000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002',
           '00000000-0000-0000-0000-0000000000a1','synthetic merge');
  IF EXISTS (SELECT 1 FROM public.sales_leads WHERE id='50000000-0000-0000-0000-000000000002') THEN RAISE EXCEPTION 'P11a: duplicate not removed'; END IF;
  IF (SELECT count(*) FROM public.intake_leads WHERE sales_lead_id='50000000-0000-0000-0000-000000000001') <> 1
     OR (SELECT count(*) FROM public.invoices WHERE lead_id='50000000-0000-0000-0000-000000000001') <> 1
     OR (SELECT count(*) FROM public.lead_emails WHERE lead_id='50000000-0000-0000-0000-000000000001') <> 1
     OR (SELECT count(*) FROM public.sales_lead_activities WHERE lead_id='50000000-0000-0000-0000-000000000001') <> 1
     OR (SELECT count(*) FROM public.sales_orders WHERE lead_id='50000000-0000-0000-0000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'P11b: child records not moved to the kept lead: %', res; END IF;
  IF (SELECT count(*) FROM public.sales_lead_merges) <> 1 THEN RAISE EXCEPTION 'P11c: merge audit row missing'; END IF;
  -- both leads on the same order: unique index collision -> whole merge refused, nothing changes
  BEGIN
    PERFORM public.merge_duplicate_sales_lead('50000000-0000-0000-0000-000000000003','50000000-0000-0000-0000-000000000004',
              '00000000-0000-0000-0000-0000000000a1','collision');
    RAISE EXCEPTION 'P11d: colliding merge unexpectedly succeeded';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  IF NOT EXISTS (SELECT 1 FROM public.sales_leads WHERE id='50000000-0000-0000-0000-000000000004')
     OR (SELECT count(*) FROM public.sales_order_locations WHERE lead_id='50000000-0000-0000-0000-000000000004') <> 1
     OR (SELECT count(*) FROM public.sales_lead_merges) <> 1 THEN
    RAISE EXCEPTION 'P11e: refused merge left partial changes'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', false);
\echo 'production-shape assertions P1-P11 passed'

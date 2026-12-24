-- SEC-15 (Phase 0A): private business documents.
--
-- Contracts, receipts, order/quote documents, proposals, signed agreements and
-- candidate/employee documents live in the `sales-documents` bucket, and
-- onboarding templates in `document-templates`. Both were created PUBLIC
-- (042_storage_buckets.sql) with SELECT policies for `anon` and every
-- `authenticated` user, so anyone could list and download them.
--
-- This migration is ADDITIVE and NON-DESTRUCTIVE:
--   * no storage object and no table row is deleted or moved;
--   * it only flips two buckets to private and removes/narrows policies;
--   * it never creates a permissive policy.
--
-- After it runs, the app serves these files only through short-lived signed
-- URLs minted by authorized server routes (src/lib/storage/privateDocuments.ts).
-- Deploy the application code BEFORE applying this migration: the new code
-- signs URLs and works whether the buckets are public or private.
--
-- The `documents` bucket stays PUBLIC on purpose: it also serves machine
-- listing photos and coffee product/guide images that must remain publicly
-- viewable. For it we only remove anonymous/any-user LISTING (enumeration) and
-- keep public downloads by exact URL working. New contract, order-document and
-- lead-list uploads no longer go to `documents` (they go to `sales-documents`).
--
-- Rollback: do NOT restore the dropped public/anon policies or flip the buckets
-- back to public. If a document becomes unreachable, fix forward in the app
-- (see docs/platform-audit/PHASE-0A-DEPLOYMENT-PLAN.md).

-- ------------------------------------------------------------
-- 1. sales-documents → private
-- ------------------------------------------------------------
UPDATE storage.buckets SET public = false WHERE id = 'sales-documents';

DROP POLICY IF EXISTS sales_documents_public_select ON storage.objects;
DROP POLICY IF EXISTS sales_documents_authenticated_select ON storage.objects;

-- Uploads: previously any signed-in user (customers included). Narrow to
-- sales staff, who upload contracts and lead lists from the browser.
DROP POLICY IF EXISTS sales_documents_authenticated_insert ON storage.objects;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'sales_documents_staff_insert'
  ) THEN
    CREATE POLICY sales_documents_staff_insert
      ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'sales-documents'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role IN ('admin', 'director_of_sales', 'market_leader', 'sales_manager', 'sales')
        )
      );
  END IF;
END $$;
-- sales_documents_service_role_all is kept (server routes use the service role).

-- ------------------------------------------------------------
-- 2. document-templates → private (all access is server-side)
-- ------------------------------------------------------------
UPDATE storage.buckets SET public = false WHERE id = 'document-templates';

DROP POLICY IF EXISTS doc_templates_public_select ON storage.objects;
DROP POLICY IF EXISTS doc_templates_authenticated_select ON storage.objects;
DROP POLICY IF EXISTS doc_templates_authenticated_insert ON storage.objects;
-- doc_templates_service_role_all is kept.

-- ------------------------------------------------------------
-- 3. documents (stays public for listing photos / product images):
--    remove anonymous and any-user listing; staff keep API read access.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS documents_public_select ON storage.objects;
DROP POLICY IF EXISTS documents_authenticated_select ON storage.objects;
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'documents_staff_select'
  ) THEN
    CREATE POLICY documents_staff_select
      ON storage.objects FOR SELECT TO authenticated
      USING (
        bucket_id = 'documents'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.role IN ('admin', 'director_of_sales', 'market_leader', 'sales_manager', 'sales')
        )
      );
  END IF;
END $$;
-- documents_authenticated_insert is kept: operators upload listing photos.

-- ------------------------------------------------------------
-- Verification (run manually after applying; read-only):
--   SELECT id, public FROM storage.buckets
--     WHERE id IN ('sales-documents','document-templates','documents');
--   SELECT policyname, roles, cmd FROM pg_policies
--     WHERE schemaname = 'storage' AND tablename = 'objects'
--       AND policyname LIKE ANY (ARRAY['sales_documents%','doc_templates%','documents%']);
-- Expected: sales-documents/document-templates public = false; no policy
-- granting SELECT to anon on these three buckets.

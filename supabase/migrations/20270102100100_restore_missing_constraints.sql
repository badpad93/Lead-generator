-- Restore constraint changes from older repo migrations that production never
-- received (012, 071, 073, 074, 148c).
-- DRAFT, NOT APPLIED. Order: local harness, staging, then production (owner).
--
-- Found on 2027-01-02 by replaying the repo's migrations on a local database
-- and comparing catalogs with production (metadata and counts only):
--   * sales_documents.type rejects 'location_agreement' and 'esign'. The signing
--     routes insert those types and do not check the insert error, so the signed
--     document never reaches the account's documents.
--   * sales_leads / sales_accounts entity_type rejects 'vending_maintenance' and
--     'micromarket', which the CRM offers as choices.
--   * user_listings.status rejects 'pending_approval', which the admin page offers.
--   * sales_deals.lead_id blocks deleting a lead that has a deal; the repo
--     intends the deal to stay and its lead_id to clear.
--   * contractor_onboarding lacks the deeper "no SSN / bank number keys in
--     step_data" check. Existing rows that would fail it: 0 on 2027-01-02.
--
-- Everything but the last item only WIDENS what is accepted, so no existing row
-- can fail. NO ROWS CHANGED, IDEMPOTENT. If a contractor_onboarding row fails
-- the new check the whole transaction rolls back.
-- It does not backfill documents that were lost before now.

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.sales_documents DROP CONSTRAINT IF EXISTS sales_documents_type_check;
ALTER TABLE public.sales_documents ADD CONSTRAINT sales_documents_type_check
  CHECK (type IN ('order_pdf', 'contract', 'receipt', 'location_agreement', 'esign'));

ALTER TABLE public.sales_leads DROP CONSTRAINT IF EXISTS sales_leads_entity_type_check;
ALTER TABLE public.sales_leads ADD CONSTRAINT sales_leads_entity_type_check
  CHECK (entity_type IN ('operator', 'location', 'machine_sales', 'vending_maintenance', 'micromarket'));

ALTER TABLE public.sales_accounts DROP CONSTRAINT IF EXISTS sales_accounts_entity_type_check;
ALTER TABLE public.sales_accounts ADD CONSTRAINT sales_accounts_entity_type_check
  CHECK (entity_type IN ('operator', 'location', 'machine_sales', 'vending_maintenance', 'micromarket'));

ALTER TABLE public.user_listings DROP CONSTRAINT IF EXISTS user_listings_status_check;
ALTER TABLE public.user_listings ADD CONSTRAINT user_listings_status_check
  CHECK (status IN ('active', 'sold', 'expired', 'removed', 'pending_verification', 'pending_approval'));

ALTER TABLE public.sales_deals DROP CONSTRAINT IF EXISTS sales_deals_lead_id_fkey;
ALTER TABLE public.sales_deals ADD CONSTRAINT sales_deals_lead_id_fkey
  FOREIGN KEY (lead_id) REFERENCES public.sales_leads(id) ON DELETE SET NULL;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'contractor_onboarding_step_data_no_pii_deep'
       AND conrelid = 'public.contractor_onboarding'::regclass
  ) THEN
    ALTER TABLE public.contractor_onboarding
      ADD CONSTRAINT contractor_onboarding_step_data_no_pii_deep
      CHECK (
        step_data::text !~*
          '"[^"]*(ssn|social[^"]*security|tin|ein|routing[^"]*number|account[^"]*number|bank[^"]*account|card[^"]*number|credit[^"]*card|dob|date[^"]*of[^"]*birth|birthdate|passport)[^"]*"[[:space:]]*:'
      );
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

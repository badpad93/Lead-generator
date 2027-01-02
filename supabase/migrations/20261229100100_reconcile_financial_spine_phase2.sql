-- ============================================================================
-- Reconcile: financial spine phase 2 (from 106_financial_spine_phase2.sql),
-- with no reminder email for invoices that already exist.
-- ============================================================================
-- Production never received 106. Same objects as 106, plus one data step:
--
--   The hourly reminder cron (src/lib/paymentReminders.ts) sends a "sent"
--   stage email to every open invoice whose last_reminder_stage is NULL and
--   sent_at is set. The moment last_reminder_stage exists, every invoice that
--   already exists would qualify, and the next run would email those buyers
--   about invoices QuickBooks delivered weeks or months ago. The owner's
--   instruction is that this run must not send that email. So, in the SAME
--   transaction that creates the column, invoices that already carry sent_at
--   are recorded as having had their "sent" stage, with last_reminder_at set
--   to their original sent_at (no reminder time is invented).
--
--   Invoices created after this migration behave exactly as the cron was
--   designed: one "sent" email at the next hourly run.
--
-- The column and the backfill commit together, so no cron run can see the
-- column without the backfill. Forward-only and idempotent: re-running
-- creates nothing new and the backfill only touches rows still NULL.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payment_reconciliation_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN (
    'missing_webhook',
    'missing_provider',
    'amount_mismatch',
    'duplicate_payment',
    'orphan_refund',
    'wrong_invoice_link',
    'stale_open_invoice',
    'other'
  )),
  provider text,
  provider_ref text,
  crm_payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  crm_invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  amount_cents bigint,
  note text NOT NULL,
  detected_at timestamptz DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles(id),
  resolution_note text,
  resolution_action text
);

CREATE INDEX IF NOT EXISTS idx_recon_unresolved ON public.payment_reconciliation_exceptions(detected_at DESC) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_recon_type ON public.payment_reconciliation_exceptions(type, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_recon_provider_ref ON public.payment_reconciliation_exceptions(provider, provider_ref);

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS last_reminder_stage text,
  ADD COLUMN IF NOT EXISTS last_reminder_at timestamptz;

-- No email for invoices that already exist (see header).
UPDATE public.invoices
   SET last_reminder_stage = 'sent',
       last_reminder_at = sent_at
 WHERE last_reminder_stage IS NULL
   AND sent_at IS NOT NULL;

ALTER TABLE public.payment_reconciliation_exceptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role only" ON public.payment_reconciliation_exceptions;
CREATE POLICY "Service role only" ON public.payment_reconciliation_exceptions
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON public.payment_reconciliation_exceptions FROM anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- Reconcile: send_to_admins flag (from 133_notification_rules_send_to_admins.sql),
-- with the new admin overdue rule seeded DISABLED.
-- ============================================================================
-- Production never received 133. Without the column, nothing reads
-- send_to_admins and admin overdue emails cannot be configured.
--
-- 133 also seeded an ENABLED 'overdue_admin' rule. Production has dozens of
-- open workflows already past their due date, so enabling it would email
-- every admin once per overdue workflow the first time the deadline cron
-- runs (that cron, /api/cron/workflows/due-soon, is not scheduled today).
-- Here the rule is inserted with enabled = false so no email burst can
-- happen by accident. To turn it on deliberately:
--   UPDATE public.workflow_notification_rules
--      SET enabled = true
--    WHERE trigger_event = 'deadline.overdue' AND template_key = 'overdue_admin';
--
-- Idempotent: 133's ON CONFLICT never fires because workflow_type and
-- stage_key are NULL (NULLs are distinct in a plain UNIQUE), so re-running it
-- would insert duplicates. This file checks with NOT EXISTS instead.
-- ============================================================================

BEGIN;

ALTER TABLE public.workflow_notification_rules
  ADD COLUMN IF NOT EXISTS send_to_admins boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.workflow_notification_rules.send_to_admins IS
  'When true, resolveRecipients loads every profiles.role=admin email and adds it to the recipient list.';

INSERT INTO public.workflow_notification_rules
  (trigger_event, workflow_type, stage_key, template_key,
   send_to_customer, send_to_assignee, send_to_team_email,
   enabled, send_once, send_to_admins, description)
SELECT 'deadline.overdue', NULL, NULL, 'overdue_admin',
       false, false, NULL,
       false, true, true,
       'Notify every admin the first time a workflow crosses its deadline (seeded disabled by reconcile; enable deliberately)'
WHERE NOT EXISTS (
  SELECT 1 FROM public.workflow_notification_rules
   WHERE trigger_event = 'deadline.overdue'
     AND workflow_type IS NULL
     AND stage_key IS NULL
     AND template_key = 'overdue_admin'
);

COMMIT;

NOTIFY pgrst, 'reload schema';

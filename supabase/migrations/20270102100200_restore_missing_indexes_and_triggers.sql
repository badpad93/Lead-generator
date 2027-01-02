-- Restore indexes (015, 016, 125) and workflow updated_at triggers (125) that
-- production lacks.
-- DRAFT, NOT APPLIED. Order: local harness, staging, then production (owner).
--
-- Indexes are speed only. The tables are small (about 1,100 rows at most on
-- 2027-01-02), so plain CREATE INDEX is quick. The seven triggers set
-- updated_at on every UPDATE; today it changes only where the code sets it.
-- NO ROWS CHANGED, no access rules touched, IDEMPOTENT.
-- Rollback: DROP INDEX / DROP TRIGGER on any name below.
--
-- Deliberately NOT restored: 125's customer and signed-in read policies on the
-- workflow tables. Production has none, the app reads those tables only with
-- the service role, and leaving them out is the tighter setting.

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS idx_sales_leads_state ON public.sales_leads(state);
CREATE INDEX IF NOT EXISTS idx_call_lists_category ON public.sales_call_lists(category);
CREATE INDEX IF NOT EXISTS idx_call_lists_assigned ON public.sales_call_lists(assigned_to);
CREATE INDEX IF NOT EXISTS idx_workflow_templates_type ON public.workflow_templates(workflow_type);
CREATE INDEX IF NOT EXISTS idx_workflow_templates_active ON public.workflow_templates(active) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_workflow_template_stages_template ON public.workflow_template_stages(template_id, stage_order);
CREATE INDEX IF NOT EXISTS idx_workflows_customer ON public.workflows(customer_id);
CREATE INDEX IF NOT EXISTS idx_workflows_company ON public.workflows(company_id);
CREATE INDEX IF NOT EXISTS idx_workflows_assigned ON public.workflows(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_workflows_type ON public.workflows(workflow_type);
CREATE INDEX IF NOT EXISTS idx_workflows_status ON public.workflows(overall_status);
CREATE INDEX IF NOT EXISTS idx_workflows_due ON public.workflows(due_date) WHERE completed_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_workflows_agreement ON public.workflows(agreement_id);
CREATE INDEX IF NOT EXISTS idx_workflows_order ON public.workflows(order_id);
CREATE INDEX IF NOT EXISTS idx_workflow_stages_workflow ON public.workflow_stages(workflow_id, stage_order);
CREATE INDEX IF NOT EXISTS idx_workflow_stages_status ON public.workflow_stages(status);
CREATE INDEX IF NOT EXISTS idx_workflow_events_workflow ON public.workflow_events(workflow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_events_type ON public.workflow_events(event_type);
CREATE INDEX IF NOT EXISTS idx_workflow_assignments_workflow ON public.workflow_assignments(workflow_id) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_workflow_assignments_user ON public.workflow_assignments(user_id) WHERE active = true;
CREATE INDEX IF NOT EXISTS idx_workflow_notes_workflow ON public.workflow_notes(workflow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_notes_visibility ON public.workflow_notes(workflow_id, visibility);
CREATE INDEX IF NOT EXISTS idx_workflow_shipments_workflow ON public.workflow_shipments(workflow_id, ship_date DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_order_items_workflow ON public.workflow_order_items(workflow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_order_items_external ON public.workflow_order_items(external_order_id);
CREATE INDEX IF NOT EXISTS idx_workflow_notification_rules_trigger
  ON public.workflow_notification_rules(trigger_event, workflow_type) WHERE enabled = true;
CREATE INDEX IF NOT EXISTS idx_workflow_notification_log_workflow ON public.workflow_notification_log(workflow_id, sent_at DESC);

CREATE OR REPLACE TRIGGER trg_workflows_touch BEFORE UPDATE ON public.workflows
  FOR EACH ROW EXECUTE FUNCTION public.workflows_touch_updated_at();
CREATE OR REPLACE TRIGGER trg_workflow_templates_touch BEFORE UPDATE ON public.workflow_templates
  FOR EACH ROW EXECUTE FUNCTION public.workflows_touch_updated_at();
CREATE OR REPLACE TRIGGER trg_workflow_stages_touch BEFORE UPDATE ON public.workflow_stages
  FOR EACH ROW EXECUTE FUNCTION public.workflows_touch_updated_at();
CREATE OR REPLACE TRIGGER trg_workflow_notes_touch BEFORE UPDATE ON public.workflow_notes
  FOR EACH ROW EXECUTE FUNCTION public.workflows_touch_updated_at();
CREATE OR REPLACE TRIGGER trg_workflow_shipments_touch BEFORE UPDATE ON public.workflow_shipments
  FOR EACH ROW EXECUTE FUNCTION public.workflows_touch_updated_at();
CREATE OR REPLACE TRIGGER trg_workflow_order_items_touch BEFORE UPDATE ON public.workflow_order_items
  FOR EACH ROW EXECUTE FUNCTION public.workflows_touch_updated_at();
CREATE OR REPLACE TRIGGER trg_workflow_notification_rules_touch BEFORE UPDATE ON public.workflow_notification_rules
  FOR EACH ROW EXECUTE FUNCTION public.workflows_touch_updated_at();

COMMIT;

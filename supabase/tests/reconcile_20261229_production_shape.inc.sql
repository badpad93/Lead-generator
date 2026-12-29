-- Production-shaped base for the 2026-12-29 reconcile package harness.
-- Part 1: production function definitions, verbatim from the catalog.

CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

-- Part 2: table shapes.
-- GENERATED from the production catalog (column names, types, defaults and
-- PK/UNIQUE/CHECK constraints only; no data) on 2026-12-29 for the tables the
-- 2026-12-29 reconcile package touches. Synthetic test use only.
-- NOT NULL is kept only where a default exists or on key columns so the
-- harness can seed minimal synthetic rows.

CREATE SEQUENCE IF NOT EXISTS public.workflow_number_seq;
CREATE SEQUENCE IF NOT EXISTS public.commerce_quote_number_seq;

CREATE TABLE public."agreement_tokens" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "token" text DEFAULT encode(gen_random_bytes(32), 'hex'::text) NOT NULL,
  "pipeline_item_id" uuid,
  "step_id" uuid,
  "location_id" uuid,
  "account_id" uuid,
  "recipient_email" text,
  "recipient_name" text,
  "industry" text,
  "zip" text,
  "pricing_score" integer,
  "pricing_tier" integer,
  "pricing_price" numeric(12,2),
  "pdf_url" text,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "signature_name" text,
  "signature_ip" text,
  "signed_at" timestamp with time zone,
  "stripe_session_id" text,
  "stripe_payment_intent_id" text,
  "paid_at" timestamp with time zone,
  "full_details_sent_at" timestamp with time zone,
  "full_details_pdf_url" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "qb_payment_id" text,
  "payment_provider" text DEFAULT 'stripe'::text,
  "financial_spine_invoice_id" uuid,
  "financial_spine_payment_id" uuid
);
CREATE TABLE public."assistant_threads" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid,
  "guest_token_hash" text,
  "storefront_tenant_id" uuid,
  "status" text DEFAULT 'open'::text NOT NULL,
  "title" text,
  "prompt_version" text,
  "last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
  "active_run_id" uuid,
  "active_run_started_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public."coffee_orders" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "operator_id" uuid,
  "order_number" text,
  "status" text DEFAULT 'pending'::text,
  "shipping_name" text,
  "shipping_address" text,
  "shipping_city" text,
  "shipping_state" text,
  "shipping_zip" text,
  "shipping_phone" text,
  "subtotal" numeric DEFAULT 0 NOT NULL,
  "shipping_estimate" numeric DEFAULT 0,
  "total" numeric DEFAULT 0 NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "qb_invoice_id" text,
  "qb_payment_id" text,
  "payment_provider" text DEFAULT 'stripe'::text,
  "financial_spine_invoice_id" uuid,
  "financial_spine_payment_id" uuid,
  "sales_order_id" uuid,
  "billing_business_name" text,
  "billing_contact_name" text,
  "billing_email" text,
  "billing_phone" text,
  "billing_address" text,
  "billing_city" text,
  "billing_state" text,
  "billing_zip" text,
  "shipping_business_name" text,
  "storefront_tenant_id" uuid,
  "base_price_total" numeric(12,2),
  "tenant_price_total" numeric(12,2),
  "commission_total" numeric(12,2),
  "tax_total" numeric(12,2) DEFAULT 0,
  "invoice_retry_attempts" integer DEFAULT 0 NOT NULL,
  "invoice_last_attempt_at" timestamp with time zone,
  "invoice_retry_failed_reason" text,
  "tracking_number" text
);
CREATE TABLE public."commerce_quotes" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid,
  "thread_id" uuid,
  "quote_number" text DEFAULT ((('VQ-'::text || to_char(now(), 'YYMMDD'::text)) || '-'::text) || lpad((nextval('commerce_quote_number_seq'::regclass))::text, 4, '0'::text)) NOT NULL,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "currency" text DEFAULT 'USD'::text NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "confirmed_version" integer,
  "confirmed_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "financing_program" text,
  "financing_status" text DEFAULT 'none'::text NOT NULL,
  "financing_application_id" uuid,
  "financing_interest_at" timestamp with time zone,
  "agreement_state" text DEFAULT 'not_required'::text NOT NULL,
  "subtotal" numeric(12,2) DEFAULT 0 NOT NULL,
  "tax_status" text DEFAULT 'pre_tax'::text NOT NULL,
  "total" numeric(12,2) DEFAULT 0 NOT NULL,
  "qb_customer_id" text,
  "qb_invoice_id" text,
  "qb_invoice_doc_number" text,
  "qb_invoice_status" text DEFAULT 'none'::text NOT NULL,
  "checkout_status" text DEFAULT 'none'::text NOT NULL,
  "checkout_url" text,
  "checkout_idempotency_key" text,
  "checkout_started_at" timestamp with time zone,
  "checkout_completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "status_reconciled_at" timestamp with time zone
);
CREATE TABLE public."financing_applications" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid,
  "full_name" text,
  "email" text,
  "phone" text,
  "date_of_birth" text,
  "citizenship_status" text,
  "credit_score_range" text,
  "net_worth_range" text,
  "annual_income" text,
  "has_verifiable_income" boolean DEFAULT false,
  "has_tax_liens" boolean DEFAULT false,
  "has_bankruptcy" boolean DEFAULT false,
  "has_judgments" boolean DEFAULT false,
  "has_felony" boolean DEFAULT false,
  "has_legal_actions" boolean DEFAULT false,
  "has_federal_debt" boolean DEFAULT false,
  "agreed_provide_docs" boolean DEFAULT false,
  "agreed_accurate_info" boolean DEFAULT false,
  "status" text DEFAULT 'submitted'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "completed_pdf_storage_path" text,
  "completed_pdf_uploaded_at" timestamp with time zone,
  "completed_pdf_original_name" text,
  "completed_pdf_size_bytes" bigint,
  "machine_listing_id" uuid
);
CREATE TABLE public."inventory_configuration" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "default_lookback_weeks" integer DEFAULT 8 NOT NULL,
  "default_safety_stock_pct" numeric(5,4) DEFAULT 0.10 NOT NULL,
  "default_order_cycle_days" integer DEFAULT 7 NOT NULL,
  "default_forecast_method" text DEFAULT 'simple'::text NOT NULL,
  "default_weight_config" jsonb DEFAULT '[{"weight": 0.65, "weeks_back_to": 4, "weeks_back_from": 1}, {"weight": 0.35, "weeks_back_to": 8, "weeks_back_from": 5}]'::jsonb NOT NULL,
  "current_formula_version" integer DEFAULT 1 NOT NULL,
  "spike_threshold_multiplier" numeric(4,2) DEFAULT 2.5 NOT NULL,
  "min_valid_weeks" integer DEFAULT 4 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_by" uuid
);
CREATE TABLE public."invoices" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "provider" text,
  "provider_invoice_id" text,
  "provider_invoice_url" text,
  "order_id" uuid,
  "agreement_id" uuid,
  "account_id" uuid,
  "lead_id" uuid,
  "buyer_profile_id" uuid,
  "buyer_email" text,
  "buyer_name" text,
  "subtotal_cents" bigint DEFAULT 0 NOT NULL,
  "tax_cents" bigint DEFAULT 0 NOT NULL,
  "discount_cents" bigint DEFAULT 0 NOT NULL,
  "total_cents" bigint DEFAULT 0 NOT NULL,
  "amount_paid_cents" bigint DEFAULT 0 NOT NULL,
  "balance_due_cents" bigint DEFAULT 0 NOT NULL,
  "currency" text DEFAULT 'USD'::text NOT NULL,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "due_date" date,
  "sent_at" timestamp with time zone,
  "paid_at" timestamp with time zone,
  "voided_at" timestamp with time zone,
  "memo" text,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "created_by" uuid
);
CREATE TABLE public."lead_purchases" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid,
  "request_id" uuid,
  "stripe_checkout_session_id" text,
  "stripe_payment_intent_id" text,
  "amount_cents" integer,
  "currency" text DEFAULT 'usd'::text NOT NULL,
  "buyer_email" text,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "qb_invoice_id" text,
  "qb_payment_id" text,
  "payment_provider" text DEFAULT 'stripe'::text,
  "financial_spine_invoice_id" uuid,
  "financial_spine_payment_id" uuid
);
CREATE TABLE public."machine_listing_purchases" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "machine_listing_id" uuid,
  "stripe_checkout_session_id" text,
  "stripe_payment_intent_id" text,
  "amount_cents" integer,
  "currency" text DEFAULT 'usd'::text NOT NULL,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "full_name" text,
  "email" text,
  "phone" text,
  "buyer_type" text,
  "business_name" text,
  "llc_status" text,
  "location_status" text,
  "location_business_name" text,
  "location_address" text,
  "location_city" text,
  "location_state" text,
  "location_zip" text,
  "site_contact_name" text,
  "site_contact_phone" text,
  "site_contact_email" text,
  "placement_type" text,
  "preferred_market" text,
  "desired_location_type" text,
  "foot_traffic" text,
  "deployment_timeline" text,
  "has_power_outlet" boolean DEFAULT false,
  "has_indoor_placement" boolean DEFAULT false,
  "has_enough_space" boolean DEFAULT false,
  "has_delivery_access" boolean DEFAULT false,
  "connectivity" text,
  "shipping_intent" text,
  "crm_account_id" uuid,
  "crm_lead_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "qb_invoice_id" text,
  "qb_payment_id" text,
  "payment_provider" text DEFAULT 'stripe'::text,
  "business_address" text,
  "business_city" text,
  "business_state" text,
  "business_zip" text,
  "financial_spine_invoice_id" uuid,
  "financial_spine_payment_id" uuid,
  "manufacturer_partner_id" uuid,
  "wholesale_price_cents_at_purchase" integer,
  "manufacturer_proceeds_cents" integer,
  "vc_margin_cents" integer,
  "shipping_cents_at_purchase" integer,
  "tax_cents_at_purchase" integer,
  "financing_proceeds_cents" integer,
  "commercial_snapshotted_at" timestamp with time zone
);
CREATE TABLE public."machine_listings" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "created_by" uuid,
  "title" text,
  "description" text,
  "city" text,
  "state" text,
  "machine_make" text,
  "machine_model" text,
  "machine_year" integer,
  "machine_type" text,
  "condition" text,
  "quantity" integer DEFAULT 1 NOT NULL,
  "asking_price" numeric,
  "includes_card_reader" boolean DEFAULT false NOT NULL,
  "includes_install" boolean DEFAULT false NOT NULL,
  "includes_delivery" boolean DEFAULT false NOT NULL,
  "photos" text[] DEFAULT '{}'::text[] NOT NULL,
  "contact_email" text,
  "contact_phone" text,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "admin_notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "image_thumb_url" text,
  "image_medium_url" text,
  "image_main_url" text,
  "buy_now_enabled" boolean DEFAULT false NOT NULL,
  "buy_now_price" integer,
  "delivery_fee_cents" integer,
  "manufacturer_partner_id" uuid,
  "wholesale_price_cents" integer,
  "brand_id" uuid
);
CREATE TABLE public."manufacturer_partners" (
  "id" uuid NOT NULL,
  "legal_company_name" text,
  "dba_or_brand" text,
  "entity_type" text DEFAULT 'manufacturer'::text NOT NULL,
  "website" text,
  "ein_tax_id" text,
  "year_established" integer,
  "company_description" text,
  "logo_storage_path" text,
  "primary_contact_name" text,
  "primary_contact_title" text,
  "primary_contact_email" text,
  "primary_contact_phone" text,
  "business_address" text,
  "business_city" text,
  "business_state" text,
  "business_zip" text,
  "business_country" text DEFAULT 'US'::text NOT NULL,
  "shipping_origin_address" text,
  "shipping_origin_city" text,
  "shipping_origin_state" text,
  "shipping_origin_zip" text,
  "additional_warehouses" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "order_acknowledgment_time_hours" integer,
  "shipment_lead_time_days" integer,
  "freight_process" text,
  "liftgate_available" boolean DEFAULT false NOT NULL,
  "inside_delivery_available" boolean DEFAULT false NOT NULL,
  "installation_available" boolean DEFAULT false NOT NULL,
  "return_policy" text,
  "warranty_summary" text,
  "warranty_doc_storage_path" text,
  "technical_contact_name" text,
  "technical_contact_email" text,
  "technical_contact_phone" text,
  "escalation_contact_name" text,
  "escalation_contact_email" text,
  "escalation_contact_phone" text,
  "inventory_update_method" text DEFAULT 'manual'::text NOT NULL,
  "inventory_update_notes" text,
  "current_step" integer DEFAULT 1 NOT NULL,
  "step_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "dwolla_customer_id" text,
  "dwolla_funding_source_url" text,
  "dwolla_verified_at" timestamp with time zone,
  "payout_status" text DEFAULT 'pending'::text NOT NULL,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "status_reason" text,
  "reviewed_by" uuid,
  "reviewed_at" timestamp with time zone,
  "suspended_at" timestamp with time zone,
  "suspended_by" uuid,
  "terminated_at" timestamp with time zone,
  "terminated_by" uuid,
  "admin_notes" text,
  "current_agreement_version" text,
  "submitted_at" timestamp with time zone,
  "approved_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public."marketplace_payouts" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "submission_id" uuid,
  "contract_id" uuid,
  "partner_id" uuid,
  "company_id" uuid,
  "amount" numeric,
  "currency" text DEFAULT 'USD'::text NOT NULL,
  "status" text DEFAULT 'queued'::text NOT NULL,
  "qb_bill_id" text,
  "qb_error" text,
  "qb_last_attempt_at" timestamp with time zone,
  "triggered_by" uuid,
  "triggered_at" timestamp with time zone DEFAULT now(),
  "sent_at" timestamp with time zone,
  "paid_at" timestamp with time zone,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "paid_method" text,
  "paid_reference" text,
  "paid_by" uuid
);
CREATE TABLE public."payments" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "provider" text,
  "provider_payment_id" text,
  "provider_charge_id" text,
  "event_id" uuid,
  "invoice_id" uuid,
  "order_id" uuid,
  "agreement_id" uuid,
  "account_id" uuid,
  "buyer_profile_id" uuid,
  "buyer_email" text,
  "amount_cents" bigint,
  "currency" text DEFAULT 'USD'::text NOT NULL,
  "method" text,
  "last4" text,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "refund_of_payment_id" uuid,
  "refund_reason" text,
  "provider_fee_cents" bigint DEFAULT 0,
  "failed_reason" text,
  "failed_at" timestamp with time zone,
  "paid_at" timestamp with time zone,
  "refunded_at" timestamp with time zone,
  "disputed_at" timestamp with time zone,
  "manual_reference" text,
  "proof_url" text,
  "proof_bucket" text,
  "proof_path" text,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "created_by" uuid
);
CREATE TABLE public."pipeline_payments" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "pipeline_item_id" uuid,
  "step_id" uuid,
  "provider" text DEFAULT 'paypal'::text NOT NULL,
  "external_order_id" text,
  "external_payment_id" text,
  "amount" numeric(12,2),
  "currency" text DEFAULT 'USD'::text NOT NULL,
  "description" text,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "payment_url" text,
  "paid_at" timestamp with time zone,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "candidate_id" uuid,
  "stripe_session_id" text,
  "stripe_payment_intent_id" text,
  "qb_invoice_id" text,
  "qb_payment_id" text,
  "financial_spine_invoice_id" uuid,
  "financial_spine_payment_id" uuid
);
CREATE TABLE public."placement_partners" (
  "id" uuid NOT NULL,
  "partner_type" text DEFAULT 'individual'::text NOT NULL,
  "business_name" text,
  "bio" text,
  "active" boolean DEFAULT true,
  "onboarding_complete" boolean DEFAULT false,
  "identity_verified_at" timestamp with time zone,
  "w9_uploaded_at" timestamp with time zone,
  "agreement_signed_at" timestamp with time zone,
  "bank_verified_at" timestamp with time zone,
  "rating" numeric(3,2),
  "acceptance_rate" numeric(3,2),
  "contracts_completed" integer DEFAULT 0,
  "capacity" integer DEFAULT 10,
  "lifetime_earnings" numeric DEFAULT 0,
  "pending_earnings" numeric DEFAULT 0,
  "qb_vendor_id" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "qb_vendor_created_at" timestamp with time zone,
  "rating_count" integer DEFAULT 0,
  "notification_preferences" jsonb DEFAULT '{}'::jsonb,
  "partner_score" numeric(5,2) DEFAULT 0,
  "partner_tier" text DEFAULT 'bronze'::text,
  "partner_tier_override" text,
  "partner_tier_computed_at" timestamp with time zone,
  "submissions_accepted_count" integer DEFAULT 0,
  "submissions_total_count" integer DEFAULT 0
);
CREATE TABLE public."placement_ratings" (
  "uid" uuid DEFAULT gen_random_uuid() NOT NULL,
  "rater_type" text,
  "rater_profile_id" uuid,
  "ratee_type" text,
  "ratee_id" uuid,
  "submission_id" uuid,
  "contract_id" uuid,
  "score" integer,
  "feedback" text,
  "tags" text[] DEFAULT '{}'::text[],
  "visibility" text DEFAULT 'admin_only'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now()
);
CREATE TABLE public."profiles" (
  "id" uuid NOT NULL,
  "full_name" text DEFAULT ''::text NOT NULL,
  "email" text DEFAULT ''::text NOT NULL,
  "avatar_url" text,
  "role" text,
  "company_name" text,
  "phone" text,
  "website" text,
  "bio" text,
  "city" text,
  "state" text,
  "zip" text,
  "country" text DEFAULT 'US'::text NOT NULL,
  "verified" boolean DEFAULT false NOT NULL,
  "rating" numeric DEFAULT 0 NOT NULL,
  "review_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "address" text,
  "digest_opt_in" boolean DEFAULT true NOT NULL,
  "digest_frequency" text DEFAULT 'weekly'::text NOT NULL,
  "digest_last_sent_at" timestamp with time zone,
  "featured" boolean DEFAULT false NOT NULL,
  "stripe_customer_id" text,
  "stripe_subscription_id" text,
  "stripe_account_id" text,
  "stripe_onboarding_complete" boolean DEFAULT false NOT NULL,
  "coffee_access_enabled" boolean DEFAULT false,
  "coffee_agreement_signed" boolean DEFAULT false,
  "coffee_application_status" text,
  "payout_email" text,
  "payout_bank_name" text,
  "payout_routing_number" text,
  "payout_account_number" text,
  "payout_notes" text,
  "payout_method" text,
  "locator_status" text DEFAULT 'pending_approval'::text,
  "email_verified" boolean DEFAULT false,
  "email_verified_at" timestamp with time zone,
  "qb_customer_id" text,
  "qb_customer_created_at" timestamp with time zone,
  "operator_marketplace_rating" numeric(3,2),
  "operator_marketplace_rating_count" integer DEFAULT 0,
  "notification_preferences" jsonb DEFAULT '{}'::jsonb,
  "coffee_pricing_tier_id" uuid,
  "referring_sales_rep_name" text,
  "logo_url" text,
  "is_provisional" boolean DEFAULT false NOT NULL,
  "provisional_created_at" timestamp with time zone,
  "claimed_at" timestamp with time zone,
  "marketing_consent" boolean,
  "marketing_consent_at" timestamp with time zone,
  "hire_date" date,
  "deleted_at" timestamp with time zone,
  "storefront_tenant_id" uuid,
  "storefront_enrolled_at" timestamp with time zone,
  "storefront_enrollment_source" text
);
CREATE TABLE public."quickbooks_connection" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "realm_id" text,
  "access_token" text,
  "refresh_token" text,
  "token_expires_at" timestamp with time zone,
  "company_name" text,
  "connected_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now()
);
CREATE TABLE public."sales_deals" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "lead_id" uuid,
  "account_id" uuid,
  "assigned_to" uuid,
  "stage" text DEFAULT 'new'::text NOT NULL,
  "value" numeric(12,2) DEFAULT 0,
  "business_name" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "locked_at" timestamp with time zone,
  "deal_quality_score" integer,
  "intent_score" integer,
  "budget_score" integer,
  "readiness_score" integer,
  "upsell_score" integer,
  "ai_summary" text,
  "ai_next_step" text,
  "ai_risk_flags" jsonb,
  "market_leader_id" uuid,
  "pipeline_item_id" uuid,
  "pipeline_id" uuid,
  "market_assignment" text
);
CREATE TABLE public."sales_goals" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid,
  "period" text,
  "target_revenue" numeric(12,2) DEFAULT 0 NOT NULL,
  "target_deals" integer DEFAULT 0 NOT NULL,
  "target_leads" integer DEFAULT 0 NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public."time_entries" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid,
  "clock_in" timestamp with time zone DEFAULT now() NOT NULL,
  "clock_out" timestamp with time zone,
  "duration_minutes" integer GENERATED ALWAYS AS (
CASE
    WHEN (clock_out IS NOT NULL) THEN ((EXTRACT(epoch FROM (clock_out - clock_in)))::integer / 60)
    ELSE NULL::integer
END) STORED,
  "notes" text,
  "admin_edited" boolean DEFAULT false NOT NULL,
  "edited_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "role" text,
  "total_hours" numeric(6,2) GENERATED ALWAYS AS (
CASE
    WHEN (clock_out IS NOT NULL) THEN round((EXTRACT(epoch FROM (clock_out - clock_in)) / 3600.0), 2)
    ELSE NULL::numeric
END) STORED
);
CREATE TABLE public."user_listing_purchases" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "listing_id" uuid,
  "buyer_id" uuid,
  "seller_id" uuid,
  "amount_cents" integer,
  "platform_fee_cents" integer,
  "seller_payout_cents" integer,
  "stripe_checkout_session_id" text,
  "stripe_payment_intent_id" text,
  "stripe_transfer_id" text,
  "status" text DEFAULT 'pending'::text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "qb_invoice_id" text,
  "qb_payment_id" text,
  "payment_provider" text DEFAULT 'stripe'::text,
  "payout_method" text,
  "payout_reference" text,
  "payout_completed_at" timestamp with time zone,
  "payout_status" text DEFAULT 'pending'::text,
  "financial_spine_invoice_id" uuid,
  "financial_spine_payment_id" uuid
);
CREATE TABLE public."warehouses" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text,
  "code" text,
  "address" text,
  "active" boolean DEFAULT true NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" uuid,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public."workflow_notification_rules" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "trigger_event" text,
  "workflow_type" text,
  "stage_key" text,
  "template_key" text,
  "send_to_customer" boolean DEFAULT false NOT NULL,
  "send_to_assignee" boolean DEFAULT false NOT NULL,
  "send_to_team_email" text,
  "enabled" boolean DEFAULT true NOT NULL,
  "send_once" boolean DEFAULT true NOT NULL,
  "delay_minutes" integer DEFAULT 0 NOT NULL,
  "description" text,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE public."workflows" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "workflow_number" text DEFAULT ('WF-'::text || lpad((nextval('workflow_number_seq'::regclass))::text, 6, '0'::text)) NOT NULL,
  "customer_id" uuid,
  "company_id" uuid,
  "workflow_type" text,
  "template_id" uuid,
  "template_version" integer,
  "title" text,
  "description" text,
  "source_type" text,
  "source_id" uuid,
  "agreement_id" uuid,
  "order_id" uuid,
  "coffee_order_id" uuid,
  "purchase_id" uuid,
  "location_request_id" uuid,
  "placement_contract_id" uuid,
  "financing_application_id" uuid,
  "website_request_id" uuid,
  "product_key" text,
  "product_name" text,
  "service_id" text,
  "quantity_purchased" numeric DEFAULT 1 NOT NULL,
  "quantity_completed" numeric DEFAULT 0 NOT NULL,
  "payment_status" text DEFAULT 'unpaid'::text NOT NULL,
  "overall_status" text DEFAULT 'not_started'::text NOT NULL,
  "priority" text DEFAULT 'normal'::text NOT NULL,
  "start_date" timestamp with time zone,
  "due_date" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "cancelled_at" timestamp with time zone,
  "cancellation_reason" text,
  "assigned_user_id" uuid,
  "primary_team" text,
  "show_assignee_to_customer" boolean DEFAULT false NOT NULL,
  "imported_from_legacy" boolean DEFAULT false NOT NULL,
  "suppress_initial_customer_email" boolean DEFAULT false NOT NULL,
  "created_by" uuid,
  "updated_by" uuid,
  "version" integer DEFAULT 1 NOT NULL,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "decline_budget_used" integer DEFAULT 0 NOT NULL,
  "deposit_paid_cents" bigint DEFAULT 0 NOT NULL,
  "total_due_cents" bigint DEFAULT 0 NOT NULL
);
ALTER TABLE public."agreement_tokens" ADD CONSTRAINT "agreement_tokens_pkey" PRIMARY KEY (id);
ALTER TABLE public."agreement_tokens" ADD CONSTRAINT "agreement_tokens_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'viewed'::text, 'signed'::text, 'paid'::text, 'expired'::text])));
ALTER TABLE public."agreement_tokens" ADD CONSTRAINT "agreement_tokens_token_key" UNIQUE (token);
ALTER TABLE public."assistant_threads" ADD CONSTRAINT "assistant_threads_pkey" PRIMARY KEY (id);
ALTER TABLE public."assistant_threads" ADD CONSTRAINT "assistant_threads_guest_token_hash_key" UNIQUE (guest_token_hash);
ALTER TABLE public."assistant_threads" ADD CONSTRAINT "assistant_threads_owner_ck" CHECK (((user_id IS NOT NULL) OR (guest_token_hash IS NOT NULL)));
ALTER TABLE public."assistant_threads" ADD CONSTRAINT "assistant_threads_status_check" CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text])));
ALTER TABLE public."coffee_orders" ADD CONSTRAINT "coffee_orders_pkey" PRIMARY KEY (id);
ALTER TABLE public."coffee_orders" ADD CONSTRAINT "coffee_orders_order_number_key" UNIQUE (order_number);
ALTER TABLE public."coffee_orders" ADD CONSTRAINT "coffee_orders_status_check" CHECK ((status = ANY (ARRAY['awaiting_payment'::text, 'pending'::text, 'processing'::text, 'shipped'::text, 'delivered'::text, 'cancelled'::text])));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_pkey" PRIMARY KEY (id);
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_agreement_state_check" CHECK ((agreement_state = ANY (ARRAY['not_required'::text, 'required_missing'::text, 'satisfied'::text])));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_checkout_idempotency_key_key" UNIQUE (checkout_idempotency_key);
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_checkout_status_check" CHECK ((checkout_status = ANY (ARRAY['none'::text, 'blocked'::text, 'link_issued'::text, 'paid'::text, 'failed'::text])));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_checkout_url_check" CHECK (((checkout_url IS NULL) OR (checkout_url ~ '^https://'::text)));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_confirmed_ck" CHECK (((status <> 'confirmed'::text) OR ((confirmed_at IS NOT NULL) AND (expires_at IS NOT NULL) AND (confirmed_version IS NOT NULL))));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_currency_check" CHECK ((currency = 'USD'::text));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_financing_program_check" CHECK (((financing_program IS NULL) OR (financing_program = ANY (ARRAY['standard'::text, 'ten_ten_ten'::text]))));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_financing_status_check" CHECK ((financing_status = ANY (ARRAY['none'::text, 'interested'::text, 'application_started'::text, 'application_submitted'::text])));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_qb_invoice_status_check" CHECK ((qb_invoice_status = ANY (ARRAY['none'::text, 'created'::text, 'sent'::text, 'paid'::text, 'void'::text])));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_quote_number_key" UNIQUE (quote_number);
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'confirmed'::text, 'checkout_pending'::text, 'invoiced'::text, 'paid'::text, 'expired'::text, 'cancelled'::text])));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_subtotal_check" CHECK ((subtotal >= (0)::numeric));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_tax_status_check" CHECK ((tax_status = ANY (ARRAY['pre_tax'::text, 'qbo_calculated'::text, 'exempt'::text])));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_total_check" CHECK ((total >= (0)::numeric));
ALTER TABLE public."commerce_quotes" ADD CONSTRAINT "commerce_quotes_version_check" CHECK ((version >= 1));
ALTER TABLE public."financing_applications" ADD CONSTRAINT "financing_applications_pkey" PRIMARY KEY (id);
ALTER TABLE public."financing_applications" ADD CONSTRAINT "financing_applications_status_check" CHECK ((status = ANY (ARRAY['submitted'::text, 'reviewing'::text, 'approved'::text, 'denied'::text])));
ALTER TABLE public."inventory_configuration" ADD CONSTRAINT "inventory_configuration_pkey" PRIMARY KEY (id);
ALTER TABLE public."inventory_configuration" ADD CONSTRAINT "inventory_configuration_current_formula_version_check" CHECK ((current_formula_version >= 1));
ALTER TABLE public."inventory_configuration" ADD CONSTRAINT "inventory_configuration_default_forecast_method_check" CHECK ((default_forecast_method = ANY (ARRAY['simple'::text, 'weighted'::text])));
ALTER TABLE public."inventory_configuration" ADD CONSTRAINT "inventory_configuration_default_lookback_weeks_check" CHECK (((default_lookback_weeks >= 6) AND (default_lookback_weeks <= 12)));
ALTER TABLE public."inventory_configuration" ADD CONSTRAINT "inventory_configuration_default_order_cycle_days_check" CHECK ((default_order_cycle_days > 0));
ALTER TABLE public."inventory_configuration" ADD CONSTRAINT "inventory_configuration_default_safety_stock_pct_check" CHECK (((default_safety_stock_pct >= (0)::numeric) AND (default_safety_stock_pct <= (1)::numeric)));
ALTER TABLE public."invoices" ADD CONSTRAINT "invoices_pkey" PRIMARY KEY (id);
ALTER TABLE public."invoices" ADD CONSTRAINT "invoices_provider_provider_invoice_id_key" UNIQUE (provider, provider_invoice_id);
ALTER TABLE public."invoices" ADD CONSTRAINT "invoices_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'open'::text, 'partially_paid'::text, 'paid'::text, 'overdue'::text, 'void'::text, 'written_off'::text])));
ALTER TABLE public."lead_purchases" ADD CONSTRAINT "lead_purchases_pkey" PRIMARY KEY (id);
ALTER TABLE public."lead_purchases" ADD CONSTRAINT "lead_purchases_stripe_checkout_session_id_key" UNIQUE (stripe_checkout_session_id);
ALTER TABLE public."lead_purchases" ADD CONSTRAINT "lead_purchases_user_id_request_id_key" UNIQUE (user_id, request_id);
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_pkey" PRIMARY KEY (id);
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_buyer_type_check" CHECK ((buyer_type = ANY (ARRAY['individual_operator'::text, 'business_owner'::text, 'investor'::text])));
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_connectivity_check" CHECK ((connectivity = ANY (ARRAY['wifi'::text, 'no_wifi'::text, 'not_sure'::text])));
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_deployment_timeline_check" CHECK ((deployment_timeline = ANY (ARRAY['asap'::text, '30_days'::text, '60_90_days'::text, '90_plus_days'::text])));
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_foot_traffic_check" CHECK ((foot_traffic = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text])));
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_llc_status_check" CHECK ((llc_status = ANY (ARRAY['yes'::text, 'no'::text, 'in_progress'::text])));
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_location_status_check" CHECK ((location_status = ANY (ARRAY['confirmed'::text, 'securing'::text, 'need_help'::text])));
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_shipping_intent_check" CHECK ((shipping_intent = ANY (ARRAY['ship_immediately'::text, 'hold_until_secured'::text])));
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text, 'refunded'::text])));
ALTER TABLE public."machine_listing_purchases" ADD CONSTRAINT "machine_listing_purchases_stripe_checkout_session_id_key" UNIQUE (stripe_checkout_session_id);
ALTER TABLE public."machine_listings" ADD CONSTRAINT "machine_listings_pkey" PRIMARY KEY (id);
ALTER TABLE public."machine_listings" ADD CONSTRAINT "machine_listings_condition_check" CHECK ((condition = ANY (ARRAY['new'::text, 'like_new'::text, 'good'::text, 'fair'::text, 'for_parts'::text])));
ALTER TABLE public."machine_listings" ADD CONSTRAINT "machine_listings_quantity_check" CHECK ((quantity > 0));
ALTER TABLE public."machine_listings" ADD CONSTRAINT "machine_listings_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'sold'::text, 'rejected'::text])));
ALTER TABLE public."machine_listings" ADD CONSTRAINT "machine_listings_wholesale_price_cents_check" CHECK (((wholesale_price_cents IS NULL) OR (wholesale_price_cents >= 0)));
ALTER TABLE public."manufacturer_partners" ADD CONSTRAINT "manufacturer_partners_pkey" PRIMARY KEY (id);
ALTER TABLE public."manufacturer_partners" ADD CONSTRAINT "manufacturer_partners_current_step_check" CHECK (((current_step >= 1) AND (current_step <= 6)));
ALTER TABLE public."manufacturer_partners" ADD CONSTRAINT "manufacturer_partners_entity_type_check" CHECK ((entity_type = ANY (ARRAY['manufacturer'::text, 'wholesaler'::text, 'distributor'::text])));
ALTER TABLE public."manufacturer_partners" ADD CONSTRAINT "manufacturer_partners_inventory_update_method_check" CHECK ((inventory_update_method = ANY (ARRAY['manual'::text, 'csv'::text, 'api'::text, 'other'::text])));
ALTER TABLE public."manufacturer_partners" ADD CONSTRAINT "manufacturer_partners_payout_status_check" CHECK ((payout_status = ANY (ARRAY['pending'::text, 'submitted'::text, 'verified'::text, 'restricted'::text, 'complete'::text])));
ALTER TABLE public."manufacturer_partners" ADD CONSTRAINT "manufacturer_partners_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'submitted'::text, 'pending_review'::text, 'changes_requested'::text, 'approved'::text, 'active'::text, 'suspended'::text, 'rejected'::text, 'terminated'::text])));
ALTER TABLE public."marketplace_payouts" ADD CONSTRAINT "marketplace_payouts_pkey" PRIMARY KEY (id);
ALTER TABLE public."marketplace_payouts" ADD CONSTRAINT "marketplace_payouts_status_check" CHECK ((status = ANY (ARRAY['awaiting_collection'::text, 'queued'::text, 'sent_to_qb'::text, 'paid'::text, 'failed'::text, 'cancelled'::text])));
ALTER TABLE public."marketplace_payouts" ADD CONSTRAINT "marketplace_payouts_submission_id_key" UNIQUE (submission_id);
ALTER TABLE public."payments" ADD CONSTRAINT "payments_pkey" PRIMARY KEY (id);
ALTER TABLE public."payments" ADD CONSTRAINT "payments_provider_provider_payment_id_key" UNIQUE (provider, provider_payment_id);
ALTER TABLE public."payments" ADD CONSTRAINT "payments_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'pending'::text, 'paid'::text, 'partial_refund'::text, 'refunded'::text, 'failed'::text, 'disputed'::text, 'chargeback'::text, 'cancelled'::text, 'written_off'::text])));
ALTER TABLE public."pipeline_payments" ADD CONSTRAINT "pipeline_payments_pkey" PRIMARY KEY (id);
ALTER TABLE public."pipeline_payments" ADD CONSTRAINT "pipeline_payments_provider_check" CHECK ((provider = ANY (ARRAY['paypal'::text, 'stripe'::text])));
ALTER TABLE public."pipeline_payments" ADD CONSTRAINT "pipeline_payments_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'created'::text, 'approved'::text, 'completed'::text, 'failed'::text, 'refunded'::text, 'cancelled'::text])));
ALTER TABLE public."placement_partners" ADD CONSTRAINT "placement_partners_pkey" PRIMARY KEY (id);
ALTER TABLE public."placement_partners" ADD CONSTRAINT "placement_partners_partner_tier_check" CHECK ((partner_tier = ANY (ARRAY['bronze'::text, 'silver'::text, 'gold'::text])));
ALTER TABLE public."placement_partners" ADD CONSTRAINT "placement_partners_partner_tier_override_check" CHECK (((partner_tier_override IS NULL) OR (partner_tier_override = ANY (ARRAY['bronze'::text, 'silver'::text, 'gold'::text]))));
ALTER TABLE public."placement_partners" ADD CONSTRAINT "placement_partners_partner_type_check" CHECK ((partner_type = ANY (ARRAY['individual'::text, 'company_owner'::text, 'company_manager'::text, 'company_agent'::text])));
ALTER TABLE public."placement_ratings" ADD CONSTRAINT "placement_ratings_pkey" PRIMARY KEY (uid);
ALTER TABLE public."placement_ratings" ADD CONSTRAINT "placement_ratings_ratee_type_check" CHECK ((ratee_type = ANY (ARRAY['partner'::text, 'operator'::text])));
ALTER TABLE public."placement_ratings" ADD CONSTRAINT "placement_ratings_rater_profile_id_submission_id_ratee_type_key" UNIQUE (rater_profile_id, submission_id, ratee_type);
ALTER TABLE public."placement_ratings" ADD CONSTRAINT "placement_ratings_rater_type_check" CHECK ((rater_type = ANY (ARRAY['partner'::text, 'operator'::text])));
ALTER TABLE public."placement_ratings" ADD CONSTRAINT "placement_ratings_score_check" CHECK (((score >= 1) AND (score <= 5)));
ALTER TABLE public."placement_ratings" ADD CONSTRAINT "placement_ratings_visibility_check" CHECK ((visibility = ANY (ARRAY['admin_only'::text, 'visible_to_ratee'::text])));
ALTER TABLE public."profiles" ADD CONSTRAINT "profiles_pkey" PRIMARY KEY (id);
ALTER TABLE public."profiles" ADD CONSTRAINT "profiles_digest_frequency_check" CHECK ((digest_frequency = ANY (ARRAY['daily'::text, 'weekly'::text, 'never'::text])));
ALTER TABLE public."profiles" ADD CONSTRAINT "profiles_role_check" CHECK ((role = ANY (ARRAY['operator'::text, 'locator'::text, 'location_manager'::text, 'requestor'::text, 'admin'::text, 'sales'::text, 'sales_manager'::text, 'director_of_sales'::text, 'market_leader'::text, 'placement_partner'::text, 'manufacturer_partner'::text, 'customer'::text])));
ALTER TABLE public."profiles" ADD CONSTRAINT "profiles_storefront_enrollment_source_check" CHECK (((storefront_enrollment_source IS NULL) OR (storefront_enrollment_source = ANY (ARRAY['invitation'::text, 'direct_link'::text, 'admin_manual'::text, 'admin_transfer'::text, 'migration'::text]))));
ALTER TABLE public."quickbooks_connection" ADD CONSTRAINT "quickbooks_connection_pkey" PRIMARY KEY (id);
ALTER TABLE public."sales_deals" ADD CONSTRAINT "sales_deals_pkey" PRIMARY KEY (id);
ALTER TABLE public."sales_deals" ADD CONSTRAINT "sales_deals_stage_check" CHECK ((stage = ANY (ARRAY['new'::text, 'contacted'::text, 'qualified'::text, 'proposal'::text, 'closing'::text, 'won'::text, 'lost'::text])));
ALTER TABLE public."sales_goals" ADD CONSTRAINT "sales_goals_pkey" PRIMARY KEY (id);
ALTER TABLE public."sales_goals" ADD CONSTRAINT "sales_goals_period_check" CHECK ((period = ANY (ARRAY['daily'::text, 'weekly'::text, 'monthly'::text, 'quarterly'::text, 'yearly'::text])));
ALTER TABLE public."sales_goals" ADD CONSTRAINT "sales_goals_user_id_period_key" UNIQUE (user_id, period);
ALTER TABLE public."time_entries" ADD CONSTRAINT "time_entries_pkey" PRIMARY KEY (id);
ALTER TABLE public."user_listing_purchases" ADD CONSTRAINT "user_listing_purchases_pkey" PRIMARY KEY (id);
ALTER TABLE public."user_listing_purchases" ADD CONSTRAINT "user_listing_purchases_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text, 'refunded'::text])));
ALTER TABLE public."warehouses" ADD CONSTRAINT "warehouses_pkey" PRIMARY KEY (id);
ALTER TABLE public."warehouses" ADD CONSTRAINT "warehouses_code_key" UNIQUE (code);
ALTER TABLE public."workflow_notification_rules" ADD CONSTRAINT "workflow_notification_rules_pkey" PRIMARY KEY (id);
ALTER TABLE public."workflow_notification_rules" ADD CONSTRAINT "workflow_notification_rules_trigger_event_workflow_type_sta_key" UNIQUE (trigger_event, workflow_type, stage_key, template_key);
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_pkey" PRIMARY KEY (id);
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_check" CHECK (((quantity_completed <= quantity_purchased) OR (metadata ? 'over_target_override'::text)));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_decline_budget_used_check" CHECK ((decline_budget_used >= 0));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_deposit_paid_cents_check" CHECK ((deposit_paid_cents >= 0));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_overall_status_check" CHECK ((overall_status = ANY (ARRAY['draft'::text, 'pending_payment'::text, 'ready_to_begin'::text, 'not_started'::text, 'in_progress'::text, 'waiting_on_customer'::text, 'waiting_on_vendor'::text, 'on_hold'::text, 'at_risk'::text, 'overdue'::text, 'completed'::text, 'cancelled'::text, 'refunded'::text, 'expired'::text])));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_payment_status_check" CHECK ((payment_status = ANY (ARRAY['unpaid'::text, 'partial'::text, 'paid'::text, 'refunded'::text, 'na'::text])));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_priority_check" CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text])));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_quantity_completed_check" CHECK ((quantity_completed >= (0)::numeric));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_quantity_purchased_check" CHECK ((quantity_purchased >= (0)::numeric));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_source_type_check" CHECK ((source_type = ANY (ARRAY['agreement'::text, 'sales_order'::text, 'coffee_order'::text, 'coffee_agreement'::text, 'machine_listing_purchase'::text, 'location_request'::text, 'placement_agreement'::text, 'financing_application'::text, 'website_request'::text, 'legacy_backfill'::text, 'admin_manual'::text])));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_total_due_cents_check" CHECK ((total_due_cents >= 0));
ALTER TABLE public."workflows" ADD CONSTRAINT "workflows_workflow_number_key" UNIQUE (workflow_number);
ALTER TABLE public."agreement_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."assistant_threads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."coffee_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."commerce_quotes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."financing_applications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."inventory_configuration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."lead_purchases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."machine_listing_purchases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."machine_listings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."manufacturer_partners" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."marketplace_payouts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."pipeline_payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."placement_partners" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."placement_ratings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."quickbooks_connection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."sales_deals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."sales_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."time_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."user_listing_purchases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."warehouses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."workflow_notification_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."workflows" ENABLE ROW LEVEL SECURITY;


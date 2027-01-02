-- Run only in a disposable local PostgreSQL database with psql -v ON_ERROR_STOP=1.
CREATE TABLE public.agreement_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), agreement_type text NOT NULL,
 version int NOT NULL, title text NOT NULL, effective_date date NOT NULL DEFAULT CURRENT_DATE,
 is_active boolean NOT NULL, content_html text NOT NULL, content_hash text,
 UNIQUE (agreement_type, version)
);
CREATE UNIQUE INDEX singleton_active ON public.agreement_templates(agreement_type) WHERE is_active;
INSERT INTO public.agreement_templates (agreement_type, version, title, is_active, content_html)
VALUES ('coffee_supply', 3, 'historical', true, 'original signed terms'),
       ('placement_provider', 1, 'other', true, 'unrelated terms');
CREATE TABLE public.user_agreements (template_id uuid REFERENCES public.agreement_templates(id), snapshot text);
INSERT INTO public.user_agreements SELECT id, content_html FROM public.agreement_templates WHERE agreement_type='coffee_supply';
\ir ../migrations/20270102100300_coffee_supply_agreement_v5.sql
\ir ../migrations/20270102100300_coffee_supply_agreement_v5.sql
UPDATE public.agreement_templates SET is_active=false WHERE agreement_type='coffee_supply' AND version=5;
UPDATE public.agreement_templates SET is_active=true WHERE agreement_type='coffee_supply' AND version=3;
\ir ../migrations/20270102100300_coffee_supply_agreement_v5.sql
DO $$
BEGIN
  IF (SELECT count(*) FROM public.agreement_templates WHERE agreement_type='coffee_supply' AND is_active) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.agreement_templates WHERE agreement_type='coffee_supply' AND version=5 AND is_active
                    AND content_html LIKE '%Five Hundred Dollars ($500.00) per brewer per month%') THEN
    RAISE EXCEPTION 'v5 missing or not uniquely active';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_agreements WHERE snapshot='original signed terms')
     OR NOT EXISTS (SELECT 1 FROM public.agreement_templates WHERE agreement_type='coffee_supply' AND version=3 AND content_html='original signed terms')
     OR NOT EXISTS (SELECT 1 FROM public.agreement_templates WHERE agreement_type='placement_provider' AND is_active) THEN
    RAISE EXCEPTION 'historical agreement or unrelated template changed';
  END IF;
END $$;

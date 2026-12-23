-- Provider offer submission must revalidate the exact active project listing
-- and the provider account, while remaining a negotiation-only action.
DO $test$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef(
    'public.submit_professional_quote_offer(uuid,bigint,text,timestamptz)'::regprocedure
  ) INTO v_def;

  IF v_def NOT ILIKE '%professional_talent_services%'
     OR v_def NOT ILIKE '%v_quote.service_id%'
     OR v_def NOT ILIKE '%v_quote.provider_id%'
     OR v_def NOT ILIKE '%approval_status%'
     OR v_def NOT ILIKE '%is_active%'
     OR v_def NOT ILIKE '%per_project%'
     OR v_def NOT ILIKE '%for share%' THEN
    RAISE EXCEPTION 'Offer submission must lock and revalidate the exact approved active project listing.';
  END IF;

  IF v_def NOT ILIKE '%professional_provider_profiles%'
     OR v_def NOT ILIKE '%account_status%'
     OR v_def NOT ILIKE '%is_profile_complete%' THEN
    RAISE EXCEPTION 'Offer submission must revalidate provider approval, profile completeness and active account.';
  END IF;

  IF v_def NOT ILIKE '%professional_service_quote_events%'
     OR v_def NOT ILIKE '%status%'
     OR v_def NOT ILIKE '%offered%' THEN
    RAISE EXCEPTION 'Offer submission must persist the auditable offer transition.';
  END IF;
END;
$test$;

-- Acceptance must revalidate the active customer, provider and quoted project listing.
DO $test$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef('public.accept_professional_quote_offer(uuid)'::regprocedure)
    INTO v_def;
  IF v_def NOT ILIKE '%public.users%'
     OR v_def NOT ILIKE '%account_status%'
     OR v_def NOT ILIKE '%professional_talent_services%'
     OR v_def NOT ILIKE '%approval_status%'
     OR v_def NOT ILIKE '%is_active%'
     OR v_def NOT ILIKE '%v_quote.provider_id%'
     OR v_def NOT ILIKE '%for share%' THEN
    RAISE EXCEPTION 'Quote acceptance must revalidate active customer/provider and lock the approved active project listing.';
  END IF;
  IF v_def NOT ILIKE '%booking_lifecycle_pending%' THEN
    RAISE EXCEPTION 'Quote acceptance must not create a booking or enable payment before the shared lifecycle exists.';
  END IF;
END;
$test$;

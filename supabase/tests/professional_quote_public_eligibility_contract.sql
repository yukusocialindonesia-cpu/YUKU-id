-- Contract: quote transitions must re-check the same public provider eligibility
-- used by Professional Services listings, including active category hierarchy.
DO $test$
DECLARE
  v_create text;
  v_offer text;
  v_accept text;
BEGIN
  SELECT pg_get_functiondef('public.create_professional_quote_request(uuid,text)'::regprocedure)
    INTO v_create;
  SELECT pg_get_functiondef('public.submit_professional_quote_offer(uuid,bigint,text,timestamp with time zone)'::regprocedure)
    INTO v_offer;
  SELECT pg_get_functiondef('public.accept_professional_quote_offer(uuid)'::regprocedure)
    INTO v_accept;

  IF v_create NOT ILIKE '%private.is_professional_talent_publicly_visible%'
     OR v_offer NOT ILIKE '%private.is_professional_talent_publicly_visible%'
     OR v_accept NOT ILIKE '%private.is_professional_talent_publicly_visible%' THEN
    RAISE EXCEPTION 'All three quote transitions must call the canonical public provider eligibility helper.';
  END IF;

  IF v_create NOT ILIKE '%professional_service_categories%'
     OR v_create NOT ILIKE '%professional_service_subcategories%'
     OR v_create NOT ILIKE '%c.is_active is true%'
     OR v_create NOT ILIKE '%sc.is_active is true%'
     OR v_offer NOT ILIKE '%professional_service_categories%'
     OR v_offer NOT ILIKE '%professional_service_subcategories%'
     OR v_offer NOT ILIKE '%c.is_active is true%'
     OR v_offer NOT ILIKE '%sc.is_active is true%'
     OR v_accept NOT ILIKE '%professional_service_categories%'
     OR v_accept NOT ILIKE '%professional_service_subcategories%'
     OR v_accept NOT ILIKE '%c.is_active is true%'
     OR v_accept NOT ILIKE '%sc.is_active is true%' THEN
    RAISE EXCEPTION 'All three quote transitions must require active category and subcategory records.';
  END IF;

  IF v_create NOT ILIKE '%s.approval_status = ''approved''%'
     OR v_create NOT ILIKE '%s.is_active is true%'
     OR v_offer NOT ILIKE '%s.approval_status = ''approved''%'
     OR v_offer NOT ILIKE '%s.is_active is true%'
     OR v_accept NOT ILIKE '%s.approval_status = ''approved''%'
     OR v_accept NOT ILIKE '%s.is_active is true%' THEN
    RAISE EXCEPTION 'All quote transitions must require an approved and active service.';
  END IF;

  IF v_create NOT ILIKE '%for share%'
     OR v_offer NOT ILIKE '%for update%'
     OR v_offer NOT ILIKE '%for share%'
     OR v_accept NOT ILIKE '%for update%'
     OR v_accept NOT ILIKE '%for share%' THEN
    RAISE EXCEPTION 'Quote state transitions and eligibility reads must retain row locking.';
  END IF;

  IF v_create NOT ILIKE '%set search_path to ''''%'
     OR v_offer NOT ILIKE '%set search_path to ''''%'
     OR v_accept NOT ILIKE '%set search_path to ''''%'
     OR v_create NOT ILIKE '%row_security to ''off''%'
     OR v_offer NOT ILIKE '%row_security to ''off''%'
     OR v_accept NOT ILIKE '%row_security to ''off''%' THEN
    RAISE EXCEPTION 'SECURITY DEFINER functions must retain pinned search_path and row_security settings.';
  END IF;

  IF NOT has_function_privilege('authenticated','public.create_professional_quote_request(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.submit_professional_quote_offer(uuid,bigint,text,timestamp with time zone)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.accept_professional_quote_offer(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.create_professional_quote_request(uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.submit_professional_quote_offer(uuid,bigint,text,timestamp with time zone)','EXECUTE')
     OR has_function_privilege('anon','public.accept_professional_quote_offer(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Quote RPC grants are missing or too broad.';
  END IF;

  IF v_accept NOT ILIKE '%insert into public.professional_project_orders%'
     OR v_accept NOT ILIKE '%awaiting_payment_activation%'
     OR v_accept NOT ILIKE '%payment_not_enabled%'
     OR v_accept ILIKE '%insert into public.bookings%'
     OR v_accept ILIKE '%process_simulated_payment%'
     OR v_accept ILIKE '%request_talent_payout%' THEN
    RAISE EXCEPTION 'Accepting a quote must retain the pending project order without activating booking, payment, or payout.';
  END IF;
END;
$test$;

-- Contract for the custom Professional Services quote-request lifecycle.
DO $test$
DECLARE
  v_def text;
BEGIN
  IF to_regclass('public.professional_service_quote_requests') IS NULL
     OR to_regclass('public.professional_service_quote_events') IS NULL THEN
    RAISE EXCEPTION 'Professional quote lifecycle tables are missing.';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.professional_service_quote_requests'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.professional_service_quote_events'::regclass) THEN
    RAISE EXCEPTION 'RLS must be enabled on quote and event tables.';
  END IF;
  IF has_table_privilege('anon','public.professional_service_quote_requests','SELECT')
     OR has_table_privilege('anon','public.professional_service_quote_events','SELECT')
     OR has_table_privilege('authenticated','public.professional_service_quote_requests','INSERT')
     OR has_table_privilege('authenticated','public.professional_service_quote_requests','UPDATE')
     OR has_table_privilege('authenticated','public.professional_service_quote_events','INSERT') THEN
    RAISE EXCEPTION 'Quote data must be private and state changes must use RPCs.';
  END IF;
  IF NOT has_function_privilege('authenticated','public.create_professional_quote_request(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.submit_professional_quote_offer(uuid,bigint,text,timestamp with time zone)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.accept_professional_quote_offer(uuid)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.decline_professional_quote_request(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.withdraw_professional_quote_request(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.create_professional_quote_request(uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.submit_professional_quote_offer(uuid,bigint,text,timestamp with time zone)','EXECUTE')
     OR has_function_privilege('anon','public.accept_professional_quote_offer(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.decline_professional_quote_request(uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.withdraw_professional_quote_request(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Quote RPC grants are missing or too broad.';
  END IF;

  SELECT pg_get_functiondef('public.create_professional_quote_request(uuid,text)'::regprocedure) INTO v_def;
  IF v_def NOT ILIKE '%pricing_unit%' OR v_def NOT ILIKE '%per_project%' THEN
    RAISE EXCEPTION 'Quote requests must be restricted to custom project-priced services.';
  END IF;

  SELECT pg_get_functiondef('public.accept_professional_quote_offer(uuid)'::regprocedure) INTO v_def;
  IF v_def ILIKE '%insert into public.bookings%'
     OR v_def ILIKE '%process_simulated_payment%'
     OR v_def ILIKE '%request_talent_payout%' THEN
    RAISE EXCEPTION 'Accepting a quote must not bypass the shared booking/payment/payout lifecycle.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.professional_service_quote_requests'::regclass
      AND conname='professional_quote_offer_consistency'
  ) THEN
    RAISE EXCEPTION 'Quote offer consistency constraint is missing.';
  END IF;
END;
$test$;

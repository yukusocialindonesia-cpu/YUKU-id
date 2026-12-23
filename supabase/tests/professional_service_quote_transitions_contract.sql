-- Verify all negotiation transitions are exposed only through authenticated RPCs.
DO $test$
BEGIN
  IF NOT has_function_privilege('authenticated','public.decline_professional_quote_request(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.withdraw_professional_quote_request(uuid)','EXECUTE')
     OR has_function_privilege('anon','public.decline_professional_quote_request(uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.withdraw_professional_quote_request(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Decline/withdraw RPC grants are missing or too broad.';
  END IF;
  IF has_table_privilege('authenticated','public.professional_service_quote_requests','DELETE')
     OR has_table_privilege('authenticated','public.professional_service_quote_events','UPDATE')
     OR has_table_privilege('authenticated','public.professional_service_quote_events','DELETE') THEN
    RAISE EXCEPTION 'Quote history must not be mutable or deletable by clients.';
  END IF;
END;
$test$;

DO $contract$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef('public.get_my_customer_cancellation_cases()'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%c.customer_id = auth.uid()%'
     OR v_def NOT LIKE '%automatic_refund_amount%'
     OR v_def NOT LIKE '%retained_pending_admin_amount%'
     OR v_def NOT LIKE '%admin_decision%' THEN
    RAISE EXCEPTION 'Customer cancellation history RPC is missing ownership filter or customer-safe decision fields';
  END IF;
  IF v_def LIKE '%admin_notes%' OR v_def LIKE '%resolved_by_admin_id%' THEN
    RAISE EXCEPTION 'Customer cancellation history RPC must not expose internal Admin notes or identifiers';
  END IF;
  IF NOT has_function_privilege('authenticated','public.get_my_customer_cancellation_cases()','EXECUTE')
     OR has_function_privilege('anon','public.get_my_customer_cancellation_cases()','EXECUTE')
     OR has_function_privilege('public','public.get_my_customer_cancellation_cases()','EXECUTE') THEN
    RAISE EXCEPTION 'Customer cancellation history RPC must be authenticated-only';
  END IF;
END;
$contract$;
SELECT 'customer_cancellation_history_contract: PASS' AS result;

-- Professional payout RPCs must remain tracked, private to authenticated users,
-- and must not copy raw bank destination data into the broad admin audit log.
DO $test$
DECLARE
  v_signature regprocedure;
  v_definition text;
  v_settings text[];
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure,
    'public.admin_list_professional_provider_payouts()'::regprocedure,
    'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure
  ] LOOP
    SELECT pg_get_functiondef(p.oid), p.proconfig
      INTO v_definition, v_settings
    FROM pg_proc p WHERE p.oid = v_signature;

    IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = v_signature) THEN
      RAISE EXCEPTION 'Professional payout RPC % must remain SECURITY DEFINER.', v_signature;
    END IF;
    IF NOT ('search_path=""' = ANY(coalesce(v_settings, ARRAY[]::text[]))) THEN
      RAISE EXCEPTION 'Professional payout RPC % must lock an empty search_path.', v_signature;
    END IF;
    IF NOT has_function_privilege('authenticated', v_signature, 'EXECUTE')
       OR has_function_privilege('anon', v_signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Professional payout RPC % has an unsafe EXECUTE grant.', v_signature;
    END IF;
  END LOOP;

  -- The legacy Professional Finance RPC is now only a permission-checked
  -- adapter; the shared Finance processor owns status transitions and audit.
  SELECT pg_get_functiondef(
    'public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure
  ) INTO v_definition;
  IF position('has_admin_permission(''finance'')' IN v_definition) = 0
     OR position('admin_process_payout(p_payout_id,v_status,p_rejection_reason,p_provider_reference)' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Professional Finance adapter must enforce Finance permission and delegate to shared payout processor.';
  END IF;

  SELECT pg_get_functiondef(
    'public.admin_process_payout(uuid,public.payout_status_type,text,text)'::regprocedure
  ) INTO v_definition;
  IF position('v_old-ARRAY[''bank_name'',''bank_account_number'',''bank_account_holder_name'']' IN v_definition) = 0
     OR position('v_new-ARRAY[''bank_name'',''bank_account_number'',''bank_account_holder_name'']' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Shared payout audit log must redact raw bank destination fields from old and new snapshots.';
  END IF;

  RAISE NOTICE 'PASS: Professional payout RPC source, grants, search_path, and audit redaction contract';
END;
$test$;

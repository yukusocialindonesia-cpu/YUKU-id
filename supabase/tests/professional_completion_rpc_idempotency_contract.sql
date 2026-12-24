-- Contract for retry-safe Professional completion RPCs.
DO $$
DECLARE
  v_submit text;
  v_confirm text;
  v_activity text;
BEGIN
  SELECT pg_get_functiondef('public.request_professional_booking_completion(uuid,text,text[])'::regprocedure)
    INTO v_submit;
  SELECT pg_get_functiondef('public.confirm_professional_booking_completion(uuid)'::regprocedure)
    INTO v_confirm;
  SELECT pg_get_functiondef('public.confirm_booking_completion(uuid)'::regprocedure)
    INTO v_activity;

  IF v_submit IS NULL
     OR position('FOR UPDATE' IN upper(v_submit)) = 0
     OR position('professional_completion_requests' IN v_submit) = 0
     OR position('RETURN v_existing.id' IN v_submit) = 0
     OR position('admin_rejected' IN v_submit) = 0
     OR position('settled_held' IN v_submit) = 0
     OR position('account_status' IN v_submit) = 0 THEN
    RAISE EXCEPTION 'FAIL: Professional submit RPC must serialize booking retries, return the existing active request, and require held escrow';
  END IF;

  IF v_confirm IS NULL
     OR position('FOR UPDATE' IN upper(v_confirm)) = 0
     OR position('customer_confirmed_pending_finance' IN v_confirm) = 0
     OR position('admin_approved_pending_finance' IN v_confirm) = 0
     OR position('admin_review_required' IN v_confirm) = 0
     OR position('Dana tetap ditahan' IN v_confirm) = 0
     OR position('account_status' IN v_confirm) = 0 THEN
    RAISE EXCEPTION 'FAIL: Professional confirmation must be retry-safe and preserve Admin review/held funds';
  END IF;

  IF v_activity IS NULL OR position('talent_id' IN v_activity) = 0 THEN
    RAISE EXCEPTION 'FAIL: existing Activity completion RPC must remain present and unchanged in its Activity participant model';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.request_professional_booking_completion(uuid,text,text[])', 'EXECUTE')
     OR has_function_privilege('anon', 'public.request_professional_booking_completion(uuid,text,text[])', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.confirm_professional_booking_completion(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.confirm_professional_booking_completion(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: Professional completion RPC execute grants must be authenticated-only';
  END IF;

  RAISE NOTICE 'PASS: Professional completion idempotency and Activity isolation contract';
END;
$$;

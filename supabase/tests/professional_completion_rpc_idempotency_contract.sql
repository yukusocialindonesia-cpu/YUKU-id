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

  IF to_regclass('public.professional_completion_requests') IS NULL
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.professional_completion_requests'::regclass)
     OR has_table_privilege('anon','public.professional_completion_requests','SELECT')
     OR has_table_privilege('authenticated','public.professional_completion_requests','SELECT')
     OR NOT has_table_privilege('service_role','public.professional_completion_requests','SELECT')
     OR NOT EXISTS (
       SELECT 1 FROM pg_indexes
       WHERE schemaname='public'
         AND tablename='professional_completion_requests'
         AND indexname='idx_professional_completion_one_active_booking'
     )
     OR NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid='public.professional_completion_requests'::regclass
         AND conname='professional_completion_requests_booking_id_fkey'
     ) THEN
    RAISE EXCEPTION 'FAIL: completion request table must exist with RLS, private direct access, active-booking uniqueness, and booking FK';
  END IF;

  RAISE NOTICE 'PASS: Professional completion idempotency and Activity isolation contract';
END;
$$;

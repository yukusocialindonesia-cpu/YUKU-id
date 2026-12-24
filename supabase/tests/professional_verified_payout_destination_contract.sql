-- Security and lifecycle contract for verified Professional payout destinations.
DO $test$
DECLARE
  v_sig regprocedure;
  v_def text;
  v_cfg text[];
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.professional_provider_payout_destinations'::regclass) THEN
    RAISE EXCEPTION 'Payout destination table must have RLS enabled.';
  END IF;
  IF has_table_privilege('authenticated','public.professional_provider_payout_destinations','SELECT')
     OR has_table_privilege('authenticated','public.professional_provider_payout_destinations','INSERT')
     OR has_table_privilege('authenticated','public.professional_provider_payout_destinations','UPDATE') THEN
    RAISE EXCEPTION 'Authenticated clients must not access payout destination table directly.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='professional-payout-evidence' AND public IS FALSE
    AND file_size_limit=5242880) THEN
    RAISE EXCEPTION 'Professional payout evidence bucket must be private and capped at 5 MB.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
    AND policyname='professional_payout_evidence_owner_insert' AND cmd='INSERT') THEN
    RAISE EXCEPTION 'Owner-only evidence upload policy is missing.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
    AND policyname='professional_payout_evidence_owner_or_finance_select' AND cmd='SELECT') THEN
    RAISE EXCEPTION 'Evidence read policy for owner and Finance is missing.';
  END IF;

  FOREACH v_sig IN ARRAY ARRAY[
    'public.submit_professional_provider_payout_destination(text,text,text,text)'::regprocedure,
    'public.get_my_professional_provider_payout_destination()'::regprocedure,
    'public.admin_list_professional_provider_payout_destinations()'::regprocedure,
    'public.admin_review_professional_provider_payout_destination(uuid,text,text)'::regprocedure,
    'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure
  ] LOOP
    SELECT p.proconfig INTO v_cfg FROM pg_proc p WHERE p.oid=v_sig;
    IF NOT (SELECT prosecdef FROM pg_proc WHERE oid=v_sig)
       OR NOT ('search_path=""'=ANY(coalesce(v_cfg,ARRAY[]::text[])))
       OR NOT has_function_privilege('authenticated',v_sig,'EXECUTE')
       OR has_function_privilege('anon',v_sig,'EXECUTE') THEN
      RAISE EXCEPTION 'Unsafe payout destination RPC security configuration: %',v_sig;
    END IF;
  END LOOP;

  SELECT pg_get_functiondef('public.submit_professional_provider_payout_destination(text,text,text,text)'::regprocedure)
    INTO v_def;
  IF position('ktp_verification_status' IN v_def)=0
     OR position('full_legal_name' IN v_def)=0
     OR position('bank_account_holder_name' IN v_def)=0
     OR position('professional-payout-evidence' IN v_def)=0 THEN
    RAISE EXCEPTION 'Destination submission must validate KTP name and uploaded ownership evidence.';
  END IF;

  SELECT pg_get_functiondef('public.admin_review_professional_provider_payout_destination(uuid,text,text)'::regprocedure)
    INTO v_def;
  IF position('has_admin_permission(''finance'')' IN v_def)=0
     OR position('admin_audit_logs' IN v_def)=0
     OR position('provider_user_id = auth.uid()' IN v_def)=0
     OR position('p_decision IS NULL' IN v_def)=0 THEN
    RAISE EXCEPTION 'Destination approval must be Finance-gated, audited, null-safe, and prohibit self-approval.';
  END IF;

  SELECT pg_get_functiondef('public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)
    INTO v_def;
  IF position('d.status = ''verified''' IN v_def)=0
     OR position('payout_destination_id' IN v_def)=0 THEN
    RAISE EXCEPTION 'Professional payout request must snapshot a Finance-verified destination.';
  END IF;

  RAISE NOTICE 'PASS: verified Professional payout destination security contract';
END;
$test$;

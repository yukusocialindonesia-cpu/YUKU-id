-- Contract: Finance-approved bank ownership proof is mandatory for Professional payout.
DO $contract$
DECLARE
  v_bucket_public boolean;
  v_def text;
  v_proconfig text[];
  v_prosecdef boolean;
  v_audit text;
  v_oid oid;
BEGIN
  SELECT public INTO v_bucket_public
  FROM storage.buckets
  WHERE id = 'professional-payout-verification-documents';
  IF v_bucket_public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Professional payout verification bucket must exist and be private';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='professional_payout_proof_owner_upload'
      AND cmd='INSERT' AND 'authenticated'=ANY(roles)
      AND with_check LIKE '%professional-payout-verification-documents%'
      AND with_check LIKE '%ownership%'
  ) THEN
    RAISE EXCEPTION 'Owner-only payout proof upload policy is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND policyname='professional_payout_proof_owner_or_finance_read'
      AND cmd='SELECT' AND 'authenticated'=ANY(roles)
      AND qual LIKE '%has_admin_permission%'
      AND qual LIKE '%professional-payout-verification-documents%'
  ) THEN
    RAISE EXCEPTION 'Owner/Finance-only payout proof read policy is missing';
  END IF;

  IF has_table_privilege('authenticated','public.professional_provider_payout_destinations','SELECT')
     OR has_table_privilege('authenticated','public.professional_provider_payout_destinations','INSERT')
     OR has_table_privilege('anon','public.professional_provider_payout_destinations','SELECT') THEN
    RAISE EXCEPTION 'Payout destination table must not be directly accessible to client roles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='professional_provider_payout_requests'
      AND column_name='payout_destination_id'
  ) THEN
    RAISE EXCEPTION 'Payout request destination snapshot reference is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.professional_provider_payout_requests'::regclass
      AND tgname='trg_guard_professional_provider_payout_destination_snapshot'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Payout request destination snapshot trigger is missing';
  END IF;
  IF has_function_privilege('authenticated','public.guard_professional_provider_payout_destination_snapshot()','EXECUTE')
     OR has_function_privilege('anon','public.guard_professional_provider_payout_destination_snapshot()','EXECUTE') THEN
    RAISE EXCEPTION 'Internal payout destination trigger function must not be directly executable by clients';
  END IF;

  FOREACH v_oid IN ARRAY ARRAY[
    'public.submit_professional_payout_destination(text,text,text,text)'::regprocedure::oid,
    'public.get_my_professional_payout_destination()'::regprocedure::oid,
    'public.admin_list_professional_payout_destinations()'::regprocedure::oid,
    'public.admin_review_professional_payout_destination(uuid,text,text)'::regprocedure::oid,
    'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure::oid
  ] LOOP
    SELECT prosecdef, proconfig INTO v_prosecdef, v_proconfig
    FROM pg_proc WHERE oid=v_oid;
    IF v_prosecdef IS DISTINCT FROM true OR NOT (coalesce(v_proconfig,ARRAY[]::text[]) @> ARRAY['search_path=""']) THEN
      RAISE EXCEPTION 'Payout destination RPC must be SECURITY DEFINER with empty search_path: %', v_oid::regprocedure;
    END IF;
    IF NOT has_function_privilege('authenticated',v_oid,'EXECUTE')
       OR has_function_privilege('anon',v_oid,'EXECUTE') THEN
      RAISE EXCEPTION 'Payout destination RPC grants are not authenticated-only: %', v_oid::regprocedure;
    END IF;
  END LOOP;

  SELECT pg_get_functiondef('public.get_my_professional_payout_destination()'::regprocedure)
    INTO v_def;
  IF v_def NOT LIKE '%masked_account_number%'
     OR v_def NOT LIKE '%right(d.bank_account_number, 4)%'
     OR v_def LIKE '%''bank_account_number'', d.bank_account_number%' THEN
    RAISE EXCEPTION 'Provider-facing destination status must mask the account number';
  END IF;

  SELECT pg_get_functiondef('public.submit_professional_payout_destination(text,text,text,text)'::regprocedure)
    INTO v_def;
  IF v_def NOT LIKE '%ktp_verification_status%'
     OR v_def NOT LIKE '%full_legal_name%'
     OR v_def NOT LIKE '%ownership_proof_path%'
     OR v_def NOT LIKE '%storage.objects%' THEN
    RAISE EXCEPTION 'Destination submission must require verified KTP name and uploaded proof';
  END IF;

  SELECT pg_get_functiondef('public.admin_review_professional_payout_destination(uuid,text,text)'::regprocedure)
    INTO v_def;
  IF v_def NOT LIKE '%has_admin_permission%'
     OR v_def NOT LIKE '%provider_user_id = auth.uid()%'
     OR v_def NOT LIKE '%ktp_verification_status%'
     OR v_def NOT LIKE '%full_legal_name%'
     OR v_def NOT LIKE '%p_decision IS NULL%'
     OR v_def NOT LIKE '%admin_audit_logs%' THEN
    RAISE EXCEPTION 'Finance review must enforce permission, no self-approval, KTP match and audit';
  END IF;
  v_audit := substring(v_def FROM position('INSERT INTO public.admin_audit_logs' IN v_def));
  IF v_audit LIKE '%bank_account_number%'
     OR v_audit LIKE '%bank_account_holder_name%'
     OR v_audit LIKE '%ownership_proof_path%' THEN
    RAISE EXCEPTION 'Finance audit must not persist bank details or private evidence paths';
  END IF;

  -- The legacy frontend adapter must compare supplied details with the Finance-
  -- verified destination, then delegate request creation to the shared-ledger RPC.
  SELECT pg_get_functiondef('public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)
    INTO v_def;
  IF v_def NOT LIKE '%status=''verified''%'
     OR v_def NOT LIKE '%d.bank_account_number%'
     OR v_def NOT LIKE '%p_bank_account_number IS NOT NULL%'
     OR v_def NOT LIKE '%request_professional_payout(p_amount,p_idempotency_key)%' THEN
    RAISE EXCEPTION 'Legacy payout adapter must accept only the verified destination and delegate to the shared ledger';
  END IF;

  -- The shared RPC must persist the exact verified destination reference and
  -- the matching bank snapshot into the shared payout request.
  SELECT pg_get_functiondef('public.request_professional_payout(bigint,uuid)'::regprocedure)
    INTO v_def;
  IF v_def NOT LIKE '%status=''verified''%'
     OR v_def NOT LIKE '%payout_destination_id%'
     OR v_def NOT LIKE '%d.bank_account_number%'
     OR v_def NOT LIKE '%d.bank_account_holder_name%' THEN
    RAISE EXCEPTION 'Shared payout requests must snapshot only the verified destination';
  END IF;
END;
$contract$;

SELECT 'professional_payout_destination_verification_contract: PASS' AS result;

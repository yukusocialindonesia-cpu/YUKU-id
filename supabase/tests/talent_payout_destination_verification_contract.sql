-- Contract test for Finance-approved Talent payout destinations.
DO $contract$
DECLARE
  v_def text;
  v_oid oid;
  v_bucket_public boolean;
BEGIN
  SELECT public INTO v_bucket_public FROM storage.buckets
  WHERE id='talent-payout-verification-documents';
  IF v_bucket_public IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Talent payout proof bucket must exist and be private';
  END IF;

  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
    AND policyname='talent_payout_proof_owner_upload' AND cmd='INSERT'
    AND 'authenticated'=ANY(roles) AND with_check LIKE '%talent-payout-verification-documents%'
    AND with_check LIKE '%ownership%') THEN
    RAISE EXCEPTION 'Talent owner-only proof upload policy is missing';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects'
    AND policyname='talent_payout_proof_owner_or_finance_read' AND cmd='SELECT'
    AND 'authenticated'=ANY(roles) AND qual LIKE '%has_admin_permission%') THEN
    RAISE EXCEPTION 'Talent owner/Finance proof read policy is missing';
  END IF;

  IF has_table_privilege('authenticated','public.talent_payout_destinations','SELECT')
     OR has_table_privilege('authenticated','public.talent_payout_destinations','INSERT')
     OR has_table_privilege('anon','public.talent_payout_destinations','SELECT') THEN
    RAISE EXCEPTION 'Talent payout destination table must not be directly accessible';
  END IF;

  -- Direct table writes must stay closed; the guarded RPC is the only client path.
  IF has_table_privilege('authenticated','public.payout_requests','INSERT')
     OR has_column_privilege('authenticated','public.payout_requests','payout_number','INSERT')
     OR has_column_privilege('authenticated','public.payout_requests','talent_id','INSERT')
     OR has_column_privilege('authenticated','public.payout_requests','amount','INSERT')
     OR has_column_privilege('authenticated','public.payout_requests','bank_name','INSERT')
     OR has_column_privilege('authenticated','public.payout_requests','bank_account_number','INSERT')
     OR has_column_privilege('authenticated','public.payout_requests','bank_account_holder_name','INSERT')
     OR has_column_privilege('authenticated','public.payout_requests','payout_provider','INSERT')
     OR has_column_privilege('authenticated','public.payout_requests','payout_status','INSERT')
     OR EXISTS (
       SELECT 1 FROM pg_policies
       WHERE schemaname='public' AND tablename='payout_requests'
         AND permissive='PERMISSIVE' AND cmd IN ('INSERT','ALL')
     ) THEN
    RAISE EXCEPTION 'Talent payout requests must not allow direct authenticated INSERT or an INSERT policy';
  END IF;
  IF NOT has_function_privilege('authenticated','public.request_talent_payout(bigint,text,text,text,uuid)','EXECUTE')
     OR has_function_privilege('anon','public.request_talent_payout(bigint,text,text,text,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'The guarded Talent payout RPC must be authenticated-only';
  END IF;

  FOREACH v_oid IN ARRAY ARRAY[
    'public.submit_talent_payout_destination(text,text,text,text)'::regprocedure::oid,
    'public.get_my_talent_payout_destination()'::regprocedure::oid,
    'public.admin_list_talent_payout_destinations()'::regprocedure::oid,
    'public.admin_review_talent_payout_destination(uuid,text,text)'::regprocedure::oid,
    'public.request_talent_payout(bigint,text,text,text,uuid)'::regprocedure::oid
  ] LOOP
    IF NOT (SELECT prosecdef FROM pg_proc WHERE oid=v_oid)
       OR NOT (SELECT coalesce(proconfig,ARRAY[]::text[]) @> ARRAY['search_path=""'] FROM pg_proc WHERE oid=v_oid) THEN
      RAISE EXCEPTION 'Talent payout RPC must be SECURITY DEFINER with empty search_path: %',v_oid::regprocedure;
    END IF;
    IF NOT has_function_privilege('authenticated',v_oid,'EXECUTE')
       OR has_function_privilege('anon',v_oid,'EXECUTE') THEN
      RAISE EXCEPTION 'Talent payout RPC grants must be authenticated-only: %',v_oid::regprocedure;
    END IF;
  END LOOP;

  SELECT pg_get_functiondef('public.submit_talent_payout_destination(text,text,text,text)'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%ktp_verification_status%' OR v_def NOT LIKE '%full_legal_name%'
     OR v_def NOT LIKE '%ownership_proof_path%' OR v_def NOT LIKE '%storage.objects%' THEN
    RAISE EXCEPTION 'Talent destination submission must verify KTP and proof ownership';
  END IF;

  SELECT pg_get_functiondef('public.admin_review_talent_payout_destination(uuid,text,text)'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%has_admin_permission%' OR v_def NOT LIKE '%admin_audit_logs%'
     OR v_def NOT LIKE '%ktp_verification_status%' OR v_def NOT LIKE '%storage.objects%' THEN
    RAISE EXCEPTION 'Finance review must verify identity, proof, and write an audit event';
  END IF;

  SELECT pg_get_functiondef('public.request_talent_payout(bigint,text,text,text,uuid)'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%talent_payout_destination_id%'
     OR v_def NOT LIKE '%status=''verified''%'
     OR v_def NOT LIKE '%payout_requests%' THEN
    RAISE EXCEPTION 'Talent payout request must snapshot only a Finance-verified destination';
  END IF;

  SELECT pg_get_functiondef('public.request_talent_payout_from_verified_destination(bigint,uuid)'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%auth.uid()%' OR v_def NOT LIKE '%status=''verified''%'
     OR v_def NOT LIKE '%request_talent_payout(%' THEN
    RAISE EXCEPTION 'Talent payout client adapter must derive the Finance-approved destination server-side';
  END IF;
  IF NOT has_function_privilege('authenticated','public.request_talent_payout_from_verified_destination(bigint,uuid)','EXECUTE')
     OR has_function_privilege('anon','public.request_talent_payout_from_verified_destination(bigint,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Verified-destination payout adapter must be authenticated-only';
  END IF;

  SELECT pg_get_functiondef('public.admin_process_payout(uuid,public.payout_status_type,text,text)'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%Alokasi payout Talent tidak sesuai%'
     OR v_def NOT LIKE '%te.talent_id IS DISTINCT FROM%'
     OR v_def NOT LIKE '%ae.talent_id IS DISTINCT FROM%' THEN
    RAISE EXCEPTION 'Finance payout completion must verify Talent and affiliate earning ownership';
  END IF;

  SELECT pg_get_functiondef('public.notify_talent_payout_requested()'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%Permintaan Pencairan Diterima%'
     OR v_def NOT LIKE '%waiting%' AND v_def NOT LIKE '%menunggu pemeriksaan Finance%'
     OR v_def NOT LIKE '%payout_id%' THEN
    RAISE EXCEPTION 'Beneficiary payout-request notification content/metadata is missing';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.payout_requests'::regclass
    AND tgname='trg_notify_talent_payout_requested' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Beneficiary payout-request notification trigger is missing';
  END IF;
  IF has_function_privilege('authenticated','public.notify_talent_payout_requested()','EXECUTE')
     OR has_function_privilege('anon','public.notify_talent_payout_requested()','EXECUTE') THEN
    RAISE EXCEPTION 'Payout notification trigger function must not be directly executable by clients';
  END IF;

  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.payout_requests'::regclass
    AND tgname='trg_guard_shared_talent_payout_destination' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Shared payout destination guard trigger is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.admin_audit_logs
    WHERE action_type='admin_process_payout'
      AND target_table='payout_requests'
      AND (
        COALESCE(old_data,'{}'::jsonb) ?| ARRAY['bank_name','bank_account_number','bank_account_holder_name']
        OR COALESCE(new_data,'{}'::jsonb) ?| ARRAY['bank_name','bank_account_number','bank_account_holder_name']
      )
  ) THEN
    RAISE EXCEPTION 'Payout audit snapshots must not retain bank-account PII';
  END IF;

  SELECT pg_get_functiondef('public.admin_process_payout(uuid,public.payout_status_type,text,text)'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%v_old-ARRAY[''bank_name'',''bank_account_number'',''bank_account_holder_name'']%'
     OR v_def NOT LIKE '%v_new-ARRAY[''bank_name'',''bank_account_number'',''bank_account_holder_name'']%' THEN
    RAISE EXCEPTION 'Payout audit writer must redact bank-account PII';
  END IF;
END;
$contract$;

SELECT 'talent_payout_destination_verification_contract: PASS' AS result;

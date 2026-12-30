DO $$
DECLARE
  v_def text;
  v_is_definer boolean;
  v_config text[];
BEGIN
  SELECT pg_get_functiondef(p.oid), p.prosecdef, p.proconfig
  INTO v_def, v_is_definer, v_config
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'admin_review_talent'
    AND pg_get_function_identity_arguments(p.oid) = 'p_talent_id uuid, p_is_approved boolean, p_ktp_status ktp_status_type, p_notes text';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'admin_review_talent signature not found';
  END IF;

  IF position('has_admin_permission' IN v_def) = 0 OR position('talent' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Talent permission guard is missing; definition: %', v_def;
  END IF;

  IF v_def NOT LIKE '%v_account_status IN (%'
     OR v_def NOT LIKE '%''banned''::public.account_status_type%'
     OR v_def NOT LIKE '%''suspended''::public.account_status_type%' THEN
    RAISE EXCEPTION 'Approval does not reject banned and suspended accounts';
  END IF;

  IF v_def NOT LIKE '%FOR UPDATE OF tp, ui, u%'
     OR v_def NOT LIKE '%ELSE account_status%' THEN
    RAISE EXCEPTION 'Row locking or non-pending status preservation is missing';
  END IF;

  IF NOT v_is_definer OR NOT ('search_path=""' = ANY(v_config)) THEN
    RAISE EXCEPTION 'SECURITY DEFINER/search_path hardening changed unexpectedly';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.admin_review_talent(uuid,boolean,public.ktp_status_type,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_review_talent(uuid,boolean,public.ktp_status_type,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'admin_review_talent EXECUTE grants are not restricted to authenticated';
  END IF;
END;
$$;

SELECT 'admin_talent_approval_account_status_contract: PASS' AS result;

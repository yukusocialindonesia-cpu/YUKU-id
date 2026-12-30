DO $$
DECLARE
  v_def text;
  v_is_definer boolean;
  v_config text[];
  v_has_unique_pair boolean;
BEGIN
  SELECT pg_get_functiondef(p.oid), p.prosecdef, p.proconfig
  INTO v_def, v_is_definer, v_config
  FROM pg_proc p
  WHERE p.oid = 'public.claim_yuku_native_push_delivery(uuid,uuid,text,uuid)'::regprocedure;

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Native push delivery claim RPC is missing';
  END IF;

  IF v_def NOT LIKE '%n.user_id = p_user_id%'
     OR v_def NOT LIKE '%ON CONFLICT (notification_id, token_hash)%'
     OR v_def NOT LIKE '%status = ''failed''%'
     OR v_def NOT LIKE '%claimed_at < now() - interval ''2 minutes''%' THEN
    RAISE EXCEPTION 'Native push claim ownership or retry rules are incomplete';
  END IF;

  IF NOT v_is_definer OR NOT ('search_path=""' = ANY(v_config)) THEN
    RAISE EXCEPTION 'Native push claim RPC must retain SECURITY DEFINER and empty search_path';
  END IF;

  IF NOT has_function_privilege('service_role', 'public.claim_yuku_native_push_delivery(uuid,uuid,text,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.claim_yuku_native_push_delivery(uuid,uuid,text,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.claim_yuku_native_push_delivery(uuid,uuid,text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Native push claim RPC must be service_role-only';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'yuku_native_push_deliveries'
      AND indexdef ILIKE '%UNIQUE% (notification_id, token_hash)%'
  ) INTO v_has_unique_pair;

  IF NOT v_has_unique_pair THEN
    RAISE EXCEPTION 'Unique notification/device idempotency key is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'yuku_native_push_deliveries'
      AND column_name = 'claim_token'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'yuku_native_push_deliveries'
      AND column_name = 'claimed_at'
  ) THEN
    RAISE EXCEPTION 'Native push claim ownership columns are missing';
  END IF;
END;
$$;

SELECT 'native_push_delivery_idempotency_contract: PASS' AS result;

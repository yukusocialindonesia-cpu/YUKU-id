-- Focused access contract for Talent payout requests and Customer booking cancellation.
-- Runs after the complete migration chain in disposable local Supabase only.
DO $contract$
DECLARE
  v_column text;
  v_definition text;
  v_trigger_count integer;
BEGIN
  IF has_table_privilege('authenticated', 'public.payout_requests', 'INSERT') THEN
    RAISE EXCEPTION 'Authenticated must not have table-level INSERT on payout_requests';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) acl
    LEFT JOIN pg_roles grantee ON grantee.oid = acl.grantee
    WHERE n.nspname = 'public' AND c.relname = 'payout_requests'
      AND acl.privilege_type = 'INSERT'
      AND COALESCE(grantee.rolname, 'PUBLIC') IN ('PUBLIC', 'anon', 'authenticated')
  ) THEN
    RAISE EXCEPTION 'PUBLIC/anon/authenticated retains a direct table INSERT ACL on payout_requests';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(a.attacl, acldefault('c', c.relowner))) acl
    LEFT JOIN pg_roles grantee ON grantee.oid = acl.grantee
    WHERE n.nspname = 'public' AND c.relname = 'payout_requests'
      AND a.attnum > 0 AND NOT a.attisdropped
      AND acl.privilege_type = 'INSERT'
      AND COALESCE(grantee.rolname, 'PUBLIC') IN ('PUBLIC', 'anon', 'authenticated')
  ) THEN
    RAISE EXCEPTION 'PUBLIC/anon/authenticated retains a direct column INSERT ACL on payout_requests';
  END IF;

  FOREACH v_column IN ARRAY ARRAY[
    'payout_number', 'talent_id', 'amount', 'bank_name',
    'bank_account_number', 'bank_account_holder_name',
    'payout_provider', 'payout_status'
  ] LOOP
    IF has_column_privilege('authenticated', 'public.payout_requests', v_column, 'INSERT') THEN
      RAISE EXCEPTION 'Authenticated retains legacy column INSERT on payout_requests.%', v_column;
    END IF;
  END LOOP;

  SELECT string_agg(format('%I [cmd=%s, roles=%s, qual=%s, check=%s]',
      p.policyname, p.cmd, p.roles, COALESCE(p.qual, '<none>'), COALESCE(p.with_check, '<none>')), '; ')
    INTO v_definition
  FROM pg_policies p
  WHERE p.schemaname = 'public' AND p.tablename = 'payout_requests'
    AND p.permissive = 'PERMISSIVE'
    AND p.cmd IN ('INSERT', 'ALL')
    AND EXISTS (
      SELECT 1 FROM unnest(p.roles) AS role_entry(role_name)
      WHERE role_entry.role_name::text IN ('authenticated', 'anon', 'public')
    );
  IF v_definition IS NOT NULL THEN
    RAISE EXCEPTION 'Client-applicable payout INSERT/ALL policy remains after migration replay: %', v_definition;
  END IF;

  -- Restrictive ALL policies are intentional defense-in-depth. They narrow
  -- access for suspended/banned accounts and must not be dropped as if they
  -- were permissive INSERT grants.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies p
    CROSS JOIN LATERAL unnest(p.roles) AS role_entry(role_name)
    WHERE p.schemaname = 'public' AND p.tablename = 'payout_requests'
      AND p.policyname = 'account_status_active_guard'
      AND p.permissive = 'RESTRICTIVE' AND p.cmd = 'ALL'
      AND role_entry.role_name::text = 'authenticated'
      AND p.qual LIKE '%is_current_user_active()%'
      AND p.with_check LIKE '%is_current_user_active()%'
  ) THEN
    RAISE EXCEPTION 'Restrictive payout account-status guard must remain installed';
  END IF;

  IF to_regprocedure('public.request_talent_payout(bigint,text,text,text,uuid)') IS NULL
     OR to_regprocedure('public.request_talent_payout_from_verified_destination(bigint,uuid)') IS NULL THEN
    RAISE EXCEPTION 'The guarded Talent payout RPC path is incomplete';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.request_talent_payout(bigint,text,text,text,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.request_talent_payout(bigint,text,text,text,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.request_talent_payout_from_verified_destination(bigint,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.request_talent_payout_from_verified_destination(bigint,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Talent payout RPC execution must be authenticated-only';
  END IF;

  SELECT pg_get_functiondef('public.request_talent_payout_from_verified_destination(bigint,uuid)'::regprocedure)
    INTO v_definition;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.request_talent_payout_from_verified_destination(bigint,uuid)'::regprocedure)
     OR NOT (SELECT COALESCE(proconfig, ARRAY[]::text[]) @> ARRAY['search_path=""'] FROM pg_proc WHERE oid = 'public.request_talent_payout_from_verified_destination(bigint,uuid)'::regprocedure)
     OR v_definition NOT LIKE '%auth.uid()%'
     OR v_definition NOT LIKE '%status=''verified''%' THEN
    RAISE EXCEPTION 'Verified-destination payout adapter must be SECURITY DEFINER, use empty search_path, derive caller identity, and require verified destination';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'bookings' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS must remain enabled on public.bookings';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies p
    CROSS JOIN LATERAL unnest(p.roles) AS role_entry(role_name)
    WHERE p.schemaname = 'public' AND p.tablename = 'bookings'
      AND p.permissive = 'PERMISSIVE'
      AND p.cmd IN ('UPDATE', 'ALL')
      AND role_entry.role_name::text IN ('authenticated', 'public')
  ) THEN
    RAISE EXCEPTION 'A client-applicable UPDATE/ALL RLS policy remains on bookings';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies p
    CROSS JOIN LATERAL unnest(p.roles) AS role_entry(role_name)
    WHERE p.schemaname = 'public' AND p.tablename = 'bookings'
      AND p.policyname = 'account_status_active_guard'
      AND p.permissive = 'RESTRICTIVE' AND p.cmd = 'ALL'
      AND role_entry.role_name::text = 'authenticated'
      AND p.qual LIKE '%is_current_user_active()%'
      AND p.with_check LIKE '%is_current_user_active()%'
  ) THEN
    RAISE EXCEPTION 'Restrictive booking account-status guard must remain installed';
  END IF;

  IF to_regprocedure('public.request_customer_cancellation(uuid,text)') IS NULL
     OR NOT has_function_privilege('authenticated', 'public.request_customer_cancellation(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.request_customer_cancellation(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Customer cancellation must use an authenticated-only RPC';
  END IF;
  SELECT pg_get_functiondef('public.request_customer_cancellation(uuid,text)'::regprocedure)
    INTO v_definition;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.request_customer_cancellation(uuid,text)'::regprocedure)
     OR NOT (SELECT COALESCE(proconfig, ARRAY[]::text[]) @> ARRAY['search_path=""'] FROM pg_proc WHERE oid = 'public.request_customer_cancellation(uuid,text)'::regprocedure)
     OR v_definition NOT LIKE '%auth.uid()%'
     OR v_definition NOT LIKE '%v_booking.customer_id <> v_actor%'
     OR v_definition NOT LIKE '%FOR UPDATE%'
     OR v_definition NOT LIKE '%customer_cancellation_cases%'
     OR v_definition NOT LIKE '%cancelled_by_customer%' THEN
    RAISE EXCEPTION 'Customer cancellation RPC must lock and own-check the booking and record the cancellation case before changing status';
  END IF;

  SELECT count(*) INTO v_trigger_count
  FROM pg_trigger
  WHERE tgrelid = 'public.bookings'::regclass
    AND tgname IN ('trg_guard_booking_status_actor', 'trg_validate_booking_update')
    AND NOT tgisinternal;
  IF v_trigger_count <> 2 THEN
    RAISE EXCEPTION 'Both booking actor and immutable-update guards must remain attached; found %', v_trigger_count;
  END IF;

  RAISE NOTICE 'PASS: payout direct-write lockdown and Customer booking RPC-only mutation contract';
END;
$contract$;

SELECT 'talent_payout_booking_direct_write_security_contract: PASS' AS result;

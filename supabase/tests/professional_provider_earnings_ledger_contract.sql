-- Contract checks for the additive Professional provider earnings ledger.
DO $test$
DECLARE
  v_constraint_count integer;
BEGIN
  IF to_regclass('public.professional_provider_earnings') IS NULL THEN
    RAISE EXCEPTION 'professional_provider_earnings table is missing';
  END IF;

  SELECT count(*) INTO v_constraint_count
  FROM pg_constraint
  WHERE conrelid = 'public.professional_provider_earnings'::regclass
    AND conname IN (
      'professional_provider_earnings_booking_id_key',
      'professional_provider_earnings_financial_split_check',
      'professional_provider_earnings_payout_bound_check',
      'professional_provider_earnings_available_status_check'
    );

  IF v_constraint_count <> 4 THEN
    RAISE EXCEPTION 'Professional earnings ledger is missing integrity constraints';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'professional_provider_earnings'
      AND c.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'Professional earnings ledger must have RLS enabled';
  END IF;

  IF has_table_privilege('anon', 'public.professional_provider_earnings', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_provider_earnings', 'SELECT') THEN
    RAISE EXCEPTION 'Professional earnings ledger must not be readable by client roles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.professional_provider_earnings'::regclass
      AND tgname = 'trg_guard_professional_provider_earning_source'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Professional earnings ledger must validate its booking beneficiary and financial snapshots';
  END IF;


  IF to_regclass('public.professional_provider_payout_requests') IS NULL
     OR to_regclass('public.professional_provider_payout_allocations') IS NULL THEN
    RAISE EXCEPTION 'Professional provider payout tables are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'professional_provider_payout_requests'
      AND c.relrowsecurity IS TRUE
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'professional_provider_payout_allocations'
      AND c.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'Professional payout tables must have RLS enabled';
  END IF;

  IF has_table_privilege('anon', 'public.professional_provider_payout_requests', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_requests', 'SELECT')
     OR has_table_privilege('anon', 'public.professional_provider_payout_allocations', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_allocations', 'SELECT') THEN
    RAISE EXCEPTION 'Professional payout tables must not be directly readable by client roles';
  END IF;

  IF to_regprocedure('public.request_professional_provider_payout(bigint,text,text,text,uuid)') IS NULL
     OR to_regprocedure('public.admin_process_professional_provider_payout(uuid,text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Professional provider payout RPC functions are missing';
  END IF;

  IF NOT has_function_privilege('authenticated',
       'public.request_professional_provider_payout(bigint,text,text,text,uuid)', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.request_professional_provider_payout(bigint,text,text,text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Provider payout request RPC grants are incorrect';
  END IF;

  IF NOT has_function_privilege('authenticated',
       'public.admin_process_professional_provider_payout(uuid,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon',
       'public.admin_process_professional_provider_payout(uuid,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Admin payout RPC grants are incorrect';
  END IF;

  -- Existing Activity accounting remains structurally separate and untouched.
  IF to_regclass('public.talent_earnings') IS NULL THEN
    RAISE EXCEPTION 'Existing Activity earnings ledger is missing';
  END IF;
END;
$test$;

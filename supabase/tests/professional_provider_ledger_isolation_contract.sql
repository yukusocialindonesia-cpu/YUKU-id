-- Contract: Professional provider earnings and payouts must stay isolated
-- from Talent's legacy payout_requests path and remain server-owned.
DO $test$
DECLARE
  v_table text;
  v_trigger_count integer;
  v_function text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'professional_completion_requests',
    'professional_provider_earnings',
    'professional_provider_payout_allocations',
    'professional_provider_payout_requests'
  ] LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      RAISE EXCEPTION 'Required Professional lifecycle table public.% is missing.', v_table;
    END IF;

    IF NOT (
      SELECT c.relrowsecurity
      FROM pg_class c
      WHERE c.oid = to_regclass('public.' || v_table)
    ) THEN
      RAISE EXCEPTION 'RLS is not enabled on public.%.', v_table;
    END IF;

    IF has_table_privilege('anon', 'public.' || v_table, 'SELECT')
       OR has_table_privilege('anon', 'public.' || v_table, 'INSERT')
       OR has_table_privilege('anon', 'public.' || v_table, 'UPDATE')
       OR has_table_privilege('authenticated', 'public.' || v_table, 'SELECT')
       OR has_table_privilege('authenticated', 'public.' || v_table, 'INSERT')
       OR has_table_privilege('authenticated', 'public.' || v_table, 'UPDATE')
       OR has_table_privilege('authenticated', 'public.' || v_table, 'DELETE')
       OR NOT has_table_privilege('service_role', 'public.' || v_table, 'SELECT') THEN
      RAISE EXCEPTION 'Professional finance/completion table public.% must remain inaccessible directly to client roles and readable by service_role.', v_table;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_trigger_count
  FROM pg_trigger
  WHERE tgrelid = 'public.professional_provider_earnings'::regclass
    AND tgname = 'trg_guard_professional_provider_earning_source'
    AND NOT tgisinternal;

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Professional earnings source-validation trigger is missing.';
  END IF;

  SELECT pg_get_functiondef(
    'public.guard_professional_provider_earning_source()'::regprocedure
  ) INTO v_function;

  IF position('professional_service' IN v_function) = 0
     OR position('professional_provider_user_id_snapshot' IN v_function) = 0
     OR position('round(NEW.gross_earning * 0.20)' IN v_function) = 0
     OR position('NEW.gross_earning - round(NEW.gross_earning * 0.20)' IN v_function) = 0
     OR position('Identitas booking dan penyedia' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Professional earnings must match the immutable booking provider snapshot and server-side 20/80 split.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_earnings'::regclass
      AND conname = 'professional_provider_earnings_booking_id_key'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_earnings'::regclass
      AND conname = 'professional_provider_earnings_provider_user_id_fkey'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_earnings'::regclass
      AND conname = 'professional_provider_earnings_payout_bound_check'
  ) THEN
    RAISE EXCEPTION 'Professional earnings uniqueness, provider ownership, or payout-bound constraints are missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_payout_requests'::regclass
      AND conname = 'professional_provider_payout_requests_idempotency_key_key'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_payout_requests'::regclass
      AND conname = 'professional_provider_payout_requests_provider_user_id_fkey'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_payout_allocations'::regclass
      AND conname = 'professional_provider_payout_allocation_unique'
  ) THEN
    RAISE EXCEPTION 'Professional payout requests/allocations must be idempotent and provider-scoped.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_completion_requests'::regclass
      AND conname = 'professional_completion_requests_booking_id_fkey'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'professional_completion_requests'
      AND indexname = 'idx_professional_completion_one_active_booking'
  ) THEN
    RAISE EXCEPTION 'Professional completion requests need a booking FK and one-active-request uniqueness.';
  END IF;

  -- Shared payout_requests permits Professional beneficiaries, while every
  -- Talent row must retain its original talent_id identity.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'payout_requests'
      AND column_name = 'talent_id'
      AND is_nullable = 'YES'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'payout_requests'
      AND column_name = 'beneficiary_kind'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payout_requests'::regclass
      AND conname = 'payout_requests_exactly_one_beneficiary'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.payout_requests'::regclass
      AND pg_get_constraintdef(oid) ILIKE '%beneficiary_kind%'
      AND pg_get_constraintdef(oid) ILIKE '%talent_id IS NOT NULL%'
  ) THEN
    RAISE EXCEPTION 'Shared payout_requests must enforce exactly one beneficiary and preserve Talent identity.';
  END IF;

  RAISE NOTICE 'PASS: Professional provider ledger, completion, and payout isolation contract';
END;
$test$;

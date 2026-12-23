-- Schema contract for additive professional beneficiary ledger foundation.
-- This does not assert that payout or professional checkout is operational.
DO $test$
DECLARE
  v_count integer;
BEGIN
  IF to_regclass('public.professional_provider_earnings') IS NULL THEN
    RAISE EXCEPTION 'Professional provider earning subledger is missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='payout_requests'
      AND column_name='beneficiary_kind' AND is_nullable='NO'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='payout_requests'
      AND column_name='beneficiary_user_id' AND is_nullable='NO'
  ) THEN
    RAISE EXCEPTION 'Payout beneficiary identity columns must be present and required.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payout_requests
    WHERE beneficiary_kind <> 'talent'
       OR beneficiary_user_id IS DISTINCT FROM talent_id
  ) THEN
    RAISE EXCEPTION 'Existing payout requests must remain mapped to their original Talent identity.';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_constraint
  WHERE conrelid='public.payout_earnings_allocations'::regclass
    AND conname='payout_earnings_allocations_exactly_one_source'
    AND contype='c';

  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Payout allocations must enforce exactly one of three earning sources.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.professional_provider_earnings'::regclass
      AND conname='professional_provider_earnings_payout_sum'
  ) THEN
    RAISE EXCEPTION 'Professional provider earning balance invariant is missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public'
      AND indexname='uq_payout_professional_earning_alloc'
  ) THEN
    RAISE EXCEPTION 'Professional payout allocation uniqueness index is missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid='public.professional_provider_earnings'::regclass
      AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Professional provider earnings must have RLS enabled.';
  END IF;

  IF has_table_privilege('anon', 'public.professional_provider_earnings', 'SELECT')
     OR has_table_privilege('authenticated', 'public.professional_provider_earnings', 'SELECT')
     OR has_table_privilege('anon', 'public.professional_provider_earnings', 'INSERT')
     OR has_table_privilege('authenticated', 'public.professional_provider_earnings', 'INSERT')
     OR has_table_privilege('anon', 'public.professional_provider_earnings', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.professional_provider_earnings', 'UPDATE') THEN
    RAISE EXCEPTION 'Client roles must not directly access professional provider earnings.';
  END IF;
END;
$test$;

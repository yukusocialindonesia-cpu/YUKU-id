-- Schema contract for additive professional beneficiary ledger foundation.
-- This does not assert that payout or professional checkout is operational.
DO $test$
DECLARE
  v_count integer;
  v_status_handler text;
  v_allocator text;
  v_dispute_guard text;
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

  -- This is a foundation-only phase: keep the legacy Talent FK/NOT NULL
  -- contract intact and prove professional payout remains closed.
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid='public.payout_requests'::regclass
      AND attname='talent_id'
      AND attnotnull
      AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Legacy payout_requests.talent_id must remain NOT NULL until every consumer is beneficiary-aware.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid='public.payout_requests'::regclass
      AND conname='payout_requests_beneficiary_identity_check'
      AND contype='c'
      AND pg_get_constraintdef(oid) ILIKE '%beneficiary_kind = ''talent''%'
      AND pg_get_constraintdef(oid) ILIKE '%beneficiary_user_id = talent_id%'
      AND pg_get_constraintdef(oid) NOT ILIKE '%professional_provider%'
  ) THEN
    RAISE EXCEPTION 'Foundation identity constraint must permit Talent identity only; provider payout requires a later reviewed migration.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payout_requests
    WHERE beneficiary_kind = 'professional_provider'
  ) THEN
    RAISE EXCEPTION 'Professional payout requests must remain disabled in the foundation phase.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.payout_requests'::regclass
      AND tgname='trg_guard_professional_provider_payout_disabled'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Fail-closed professional payout trigger is missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgrelid='public.payout_earnings_allocations'::regclass
      AND tgname='trg_guard_payout_allocation_beneficiary_foundation'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Payout allocation beneficiary guard trigger is missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc
    WHERE oid='public.guard_payout_allocation_beneficiary_foundation()'::regprocedure
      AND prosecdef
  ) THEN
    RAISE EXCEPTION 'Payout allocation guard must perform its locked cross-table checks in a privileged trigger context.';
  END IF;

  IF (
    SELECT pg_get_functiondef('public.guard_payout_allocation_beneficiary_foundation()'::regprocedure)
  ) NOT ILIKE '%professional_provider_earning_id is not null%'
     OR (
    SELECT pg_get_functiondef('public.guard_payout_allocation_beneficiary_foundation()'::regprocedure)
  ) NOT ILIKE '%v_source_owner_id is distinct from v_talent_id%'
     OR (
    SELECT pg_get_functiondef('public.guard_payout_allocation_beneficiary_foundation()'::regprocedure)
  ) NOT ILIKE '%for update%' THEN
    RAISE EXCEPTION 'Payout allocation guard must block professional source rows and enforce locked beneficiary/source ownership equality.';
  END IF;

  -- Legacy payout consumers remain Talent/Affiliate-only. A third source
  -- must not fall through an ELSE branch and be treated as affiliate earnings.
  SELECT pg_get_functiondef('public.handle_payout_status_update()'::regprocedure)
    INTO v_status_handler;
  SELECT pg_get_functiondef('public.allocate_payout_earnings_after_insert()'::regprocedure)
    INTO v_allocator;
  SELECT pg_get_functiondef('public.guard_payout_completion_during_dispute()'::regprocedure)
    INTO v_dispute_guard;

  IF v_status_handler NOT ILIKE '%talent_earning_id%'
     OR v_status_handler NOT ILIKE '%affiliate_earning_id%'
     OR v_status_handler ILIKE '%professional_provider_earning_id%' THEN
    RAISE EXCEPTION 'Legacy payout status handler changed; provider settlement requires a reviewed beneficiary-aware rewrite.';
  END IF;

  IF v_allocator NOT ILIKE '%talent_earnings%'
     OR v_allocator NOT ILIKE '%talent_affiliate_earnings%'
     OR v_allocator ILIKE '%professional_provider_earnings%' THEN
    RAISE EXCEPTION 'Legacy payout allocator must remain Talent/Affiliate-only while professional allocations are blocked.';
  END IF;

  IF v_dispute_guard NOT ILIKE '%talent_earnings%'
     OR v_dispute_guard NOT ILIKE '%talent_affiliate_earnings%'
     OR v_dispute_guard ILIKE '%professional_provider_earnings%' THEN
    RAISE EXCEPTION 'Legacy dispute guard changed; provider payout must remain disabled until its own hold checks are implemented.';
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

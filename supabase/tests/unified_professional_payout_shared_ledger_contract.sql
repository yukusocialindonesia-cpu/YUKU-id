-- Contract assertions for unified Professional payouts.
-- Run only after the unified payout migration is applied to a disposable/staging DB.
-- This file intentionally performs no writes and creates no fixtures or balances.

DO $contract$
DECLARE
  v_def text;
BEGIN
  -- Shared request discriminator and beneficiary identity.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='payout_requests'
      AND column_name='beneficiary_kind'
  ) THEN
    RAISE EXCEPTION 'Missing payout_requests.beneficiary_kind';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='payout_requests'
      AND column_name='professional_provider_user_id'
  ) THEN
    RAISE EXCEPTION 'Missing payout_requests.professional_provider_user_id';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='payout_earnings_allocations'
      AND column_name='professional_earning_id'
  ) THEN
    RAISE EXCEPTION 'Missing payout_earnings_allocations.professional_earning_id';
  END IF;

  -- A single allocation row must identify exactly one of the three source ledgers.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payout_earnings_allocations'::regclass
      AND conname='payout_earnings_allocations_exactly_one_source'
      AND pg_get_constraintdef(oid) ILIKE '%professional_earning_id%'
  ) THEN
    RAISE EXCEPTION 'Shared payout allocation does not enforce exactly one of three source ledgers';
  END IF;

  -- Request ownership must be exclusive: legacy Talent or Professional, never both/neither.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payout_requests'::regclass
      AND conname='payout_requests_exactly_one_beneficiary'
  ) THEN
    RAISE EXCEPTION 'Missing exactly-one-beneficiary constraint';
  END IF;

  -- The Professional source must be protected by an FK and request-scoped uniqueness.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payout_earnings_allocations'::regclass
      AND contype='f'
      AND pg_get_constraintdef(oid) ILIKE '%professional_provider_earnings%'
  ) THEN
    RAISE EXCEPTION 'Missing Professional earning foreign key on shared allocations';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public'
      AND indexname='uq_payout_professional_earning_alloc'
  ) THEN
    RAISE EXCEPTION 'Missing Professional earning allocation uniqueness index';
  END IF;

  -- Public RPC surface: request, shared Finance processor, and provider summary.
  IF to_regprocedure('public.request_professional_payout(bigint,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Missing request_professional_payout(bigint,uuid)';
  END IF;
  IF to_regprocedure('public.admin_process_payout(uuid,payout_status_type,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Shared Finance processor signature changed unexpectedly';
  END IF;

  -- The critical shared trigger functions must contain Professional source handling.
  SELECT pg_get_functiondef('public.allocate_payout_earnings_after_insert()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_earnings' IN v_def)=0
     OR position('professional_earning_id' IN v_def)=0 THEN
    RAISE EXCEPTION 'Shared allocator does not allocate Professional earnings';
  END IF;

  SELECT pg_get_functiondef('public.handle_payout_status_update()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_earnings' IN v_def)=0
     OR position('professional_earning_id' IN v_def)=0 THEN
    RAISE EXCEPTION 'Shared payout status handler does not release/settle Professional earnings';
  END IF;

  SELECT pg_get_functiondef('public.guard_payout_completion_during_dispute()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_earnings' IN v_def)=0
     OR position('professional_earning_id' IN v_def)=0 THEN
    RAISE EXCEPTION 'Shared dispute guard does not protect Professional allocations';
  END IF;

  -- A Professional idempotent retry is bound to the same verified bank destination.
  SELECT pg_get_functiondef('public.request_professional_payout(bigint,uuid)'::regprocedure)
    INTO v_def;
  IF position('payout_destination_id' IN v_def)=0
     OR position('bank_account_number' IN v_def)=0
     OR position('bank_account_holder_name' IN v_def)=0
     OR position('select * into d from public.professional_provider_payout_destinations' IN lower(v_def))=0
     OR position('select * into d from public.professional_provider_payout_destinations' IN lower(v_def)) >
        position('select * into v_existing from public.payout_requests' IN lower(v_def)) THEN
    RAISE EXCEPTION 'Professional payout idempotency is not bound to a populated verified bank snapshot';
  END IF;

  -- Professional payout history must read from the shared aggregate.
  SELECT pg_get_functiondef('public.get_my_professional_provider_finance_summary()'::regprocedure)
    INTO v_def;
  IF position('payout_requests' IN v_def)=0
     OR position('professional_provider_payout_requests' IN v_def)>0 THEN
    RAISE EXCEPTION 'Professional finance summary still reads the isolated payout request table';
  END IF;

  -- Professional queue must read shared requests and not expose full bank account numbers.
  SELECT pg_get_functiondef('public.admin_list_professional_provider_payouts()'::regprocedure)
    INTO v_def;
  IF position('payout_requests' IN v_def)=0
     OR position('professional_provider_payout_requests' IN v_def)>0 THEN
    RAISE EXCEPTION 'Professional Finance queue still reads the isolated payout request table';
  END IF;
  IF position('bank_account_number' IN v_def)>0
     AND position('right(' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Professional Finance queue appears to return unmasked account numbers';
  END IF;

  -- Shared requests must validate the exact verified payout destination snapshot.
  SELECT pg_get_functiondef('public.guard_shared_professional_payout_destination()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_payout_destinations' IN v_def)=0
     OR position('bank_account_number' IN v_def)=0
     OR position('professional_provider_user_id' IN v_def)=0 THEN
    RAISE EXCEPTION 'Shared Professional payout does not bind the verified destination snapshot';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.payout_requests'::regclass
      AND tgname='trg_guard_shared_professional_payout_destination'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Missing verified destination trigger on shared payout requests';
  END IF;

  -- The request RPC must enforce Finance-verified bank details and KTP identity.
  SELECT pg_get_functiondef('public.request_professional_payout(bigint,uuid)'::regprocedure)
    INTO v_def;
  IF position('status=''verified''' IN lower(v_def))=0
     OR position('ownership_proof_path' IN lower(v_def))=0
     OR position('ktp_verification_status' IN lower(v_def))=0
     OR position('full_legal_name' IN lower(v_def))=0
     OR position('is_verified_18' IN lower(v_def))=0
     OR position('review_status' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Professional payout request does not enforce verified destination, KTP name, age and provider approval';
  END IF;

  -- Legacy Finance UI actions must map paid to the shared completion status.
  SELECT pg_get_functiondef('public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)
    INTO v_def;
  IF position('completed_provider_confirmed' IN lower(v_def))=0
     OR position('admin_process_payout' IN lower(v_def))=0
     OR position('has_admin_permission(''finance'')' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Professional Finance adapter does not use the shared payout processor';
  END IF;

  -- Notifications must be beneficiary-aware and route Professional users separately.
  SELECT pg_get_functiondef('public.notify_on_payout_status_change()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_user_id' IN v_def)=0 THEN
    RAISE EXCEPTION 'Payout status notification is not beneficiary-aware';
  END IF;


  -- Shared request ownership must allow Professional without weakening the
  -- existing Talent FK for Talent rows.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='payout_requests'
      AND column_name='talent_id' AND is_nullable='NO'
  ) THEN
    RAISE EXCEPTION 'payout_requests.talent_id must be nullable for Professional beneficiaries';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payout_requests'::regclass
      AND contype='f'
      AND pg_get_constraintdef(oid) ILIKE '%professional_provider_profiles%'
  ) THEN
    RAISE EXCEPTION 'Missing Professional provider beneficiary foreign key';
  END IF;

  -- Admin dashboard must keep Talent totals isolated and expose Professional totals.
  SELECT pg_get_functiondef('public.get_admin_dashboard_overview()'::regprocedure)
    INTO v_def;
  IF position('beneficiary_kind=''talent''' IN lower(v_def))=0
     OR position('professional_payouts_pending' IN lower(v_def))=0
     OR position('professional_payouts_paid' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Admin dashboard payout metrics are not separated by beneficiary';
  END IF;

  -- The row-level read boundary must include the Professional owner explicitly.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='payout_requests'
      AND cmd='SELECT'
      AND position('professional_provider_user_id' IN coalesce(qual,'')) > 0
  ) THEN
    RAISE EXCEPTION 'Payout request SELECT policy does not include Professional owner';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='payout_earnings_allocations'
      AND cmd='SELECT'
      AND position('professional_provider_user_id' IN coalesce(qual,'')) > 0
  ) THEN
    RAISE EXCEPTION 'Payout allocation SELECT policy does not include Professional owner';
  END IF;

  -- Talent idempotency must never resolve to a Professional payout row.
  SELECT pg_get_functiondef('public.request_talent_payout(bigint,text,text,text,uuid)'::regprocedure)
    INTO v_def;
  IF position('beneficiary_kind' IN v_def)=0
     OR position('is distinct from ''talent''' IN lower(v_def))=0
     OR position('talent_id is distinct from' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Talent payout idempotency is not isolated from Professional beneficiaries';
  END IF;

  -- Server-side validator and Finance processor must retain the beneficiary
  -- discriminator; a third FK alone is not sufficient.
  SELECT pg_get_functiondef('public.validate_payout_request_before_insert()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_user_id' IN v_def)=0
     OR position('professional_provider_earnings' IN v_def)=0 THEN
    RAISE EXCEPTION 'Shared request validator does not validate Professional balance and ownership';
  END IF;

  SELECT pg_get_functiondef('public.admin_process_payout(uuid,payout_status_type,text,text)'::regprocedure)
    INTO v_def;
  IF position('professional_earning_id' IN v_def)=0
     OR position('professional_provider_earnings' IN v_def)=0 THEN
    RAISE EXCEPTION 'Shared Finance processor does not process Professional allocations';
  END IF;
  IF position('v_old-array[' IN regexp_replace(lower(v_def), '\\s+', '', 'g'))=0
     OR position('v_new-array[' IN regexp_replace(lower(v_def), '\\s+', '', 'g'))=0
     OR position('bank_account_number' IN lower(v_def))=0
     OR position('bank_name' IN lower(v_def))=0
     OR position('bank_account_holder_name' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Finance audit path must explicitly strip all bank snapshot fields before logging';
  END IF;
  IF position('p_new_status=''failed''' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Shared Finance processor must release allocations for failed transfers';
  END IF;

  -- All payout notifications must select the actual beneficiary and route.
  SELECT pg_get_functiondef('public.notify_admin_payout_requested()'::regprocedure)
    INTO v_def;
  IF position('beneficiary_kind' IN v_def)=0 THEN
    RAISE EXCEPTION 'Admin payout request notification is not beneficiary-aware';
  END IF;
  SELECT pg_get_functiondef('public.notify_talent_payout_processing()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_user_id' IN v_def)=0 THEN
    RAISE EXCEPTION 'Processing notification does not route Professional beneficiaries';
  END IF;


  -- Applied refund adjustments must reduce available payout and settlement thresholds.
  SELECT pg_get_functiondef('public.validate_payout_request_before_insert()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_earning_adjustments' IN v_def)=0
     OR position('adj.status = ''applied''' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Professional payout validator does not subtract applied refund adjustments';
  END IF;

  SELECT pg_get_functiondef('public.allocate_payout_earnings_after_insert()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_earning_adjustments' IN v_def)=0
     OR position('earning.id' IN lower(v_def))=0
     OR position('adj.status = ''applied''' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Professional allocator does not safely subtract applied adjustments with a qualified earning reference';
  END IF;

  SELECT pg_get_functiondef('public.handle_payout_status_update()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_earning_adjustments' IN v_def)=0
     OR position('adj.status=''applied''' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Professional payout settlement does not account for applied refund adjustments';
  END IF;

  -- Dispute settlement guard must inspect both source booking (when present)
  -- and the Professional earning's own dispute status.
  SELECT pg_get_functiondef('public.guard_payout_completion_during_dispute()'::regprocedure)
    INTO v_def;
  IF position('professional_provider_earnings' IN v_def)=0
     OR position('disputed_hold' IN lower(v_def))=0
     OR position('for update' IN lower(v_def))=0 THEN
    RAISE EXCEPTION 'Professional payout settlement is not locked against active disputes';
  END IF;

  RAISE NOTICE 'Unified Professional payout contract assertions passed.';
END;
$contract$;

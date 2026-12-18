-- Stage D: Social Experience exact service ID foundation contract checks.
-- Run after migration 60 in a disposable/staging database.
DO $$
DECLARE
  v_service_id_attnum SMALLINT;
BEGIN
  SELECT attnum INTO v_service_id_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.bookings'::regclass
    AND attname = 'service_id'
    AND NOT attisdropped;

  IF v_service_id_attnum IS NULL THEN
    RAISE EXCEPTION 'bookings.service_id is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public.bookings'::regclass
      AND attname = 'service_id'
      AND NOT attisdropped
      AND attnotnull
  ) THEN
    RAISE EXCEPTION 'bookings.service_id must remain nullable for legacy history';
  END IF;

  IF to_regprocedure('public.create_booking_for_service(uuid,public.booking_mode_type,timestamp with time zone,numeric,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Exact service booking RPC is missing';
  END IF;

  IF to_regprocedure('public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Legacy booking RPC signature must remain available';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.bookings'::regclass
      AND tgname = 'trg_assign_booking_service_snapshot'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Service identity snapshot trigger is missing';
  END IF;

  IF position('set_config' IN pg_get_functiondef(to_regprocedure('public.create_booking_for_service(uuid,public.booking_mode_type,timestamp with time zone,numeric,text,text)'))) = 0 THEN
    RAISE EXCEPTION 'Exact service ID is not propagated to the booking insert trigger';
  END IF;

  IF position('current_setting' IN pg_get_functiondef('public.assign_booking_service_snapshot()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Booking insert trigger does not consume the exact service ID';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger assign_trigger
    JOIN pg_trigger financial_trigger
      ON financial_trigger.tgrelid = assign_trigger.tgrelid
    WHERE assign_trigger.tgrelid = 'public.bookings'::regclass
      AND assign_trigger.tgname = 'trg_assign_booking_service_snapshot'
      AND financial_trigger.tgname = 'trg_calculate_booking_financials'
      AND assign_trigger.tgname < financial_trigger.tgname
      AND NOT assign_trigger.tgisinternal
      AND NOT financial_trigger.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Service identity trigger must run before financial snapshot trigger';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.talent_services'::regclass
      AND conname = 'uq_talent_activity'
  ) THEN
    RAISE EXCEPTION 'Multi-offer-per-category rollout expects the legacy one-service-per-category constraint to be removed';
  END IF;

  IF position('v_matching_service_count > 1' IN pg_get_functiondef('public.assign_booking_service_snapshot()'::regprocedure)) = 0
     OR position('v_matching_service_count = 0' IN pg_get_functiondef('public.assign_booking_service_snapshot()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Legacy category-only booking must reject missing or ambiguous active approved services';
  END IF;

  IF to_regprocedure('public.enforce_booking_talent_service_mode()') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.bookings'::regclass
         AND tgname = 'trg_z_enforce_booking_talent_service_mode'
         AND NOT tgisinternal
     ) THEN
    RAISE EXCEPTION 'Booking-time Talent service mode guard/trigger is missing';
  END IF;

  IF position('Online Only' IN pg_get_functiondef('public.enforce_booking_talent_service_mode()'::regprocedure)) = 0
     OR position('Offline Only' IN pg_get_functiondef('public.enforce_booking_talent_service_mode()'::regprocedure)) = 0
     OR position('Offline & Online' IN pg_get_functiondef('public.enforce_booking_talent_service_mode()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Booking-time Talent mode guard does not cover all supported profile modes';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger assign_trigger
    JOIN pg_trigger mode_trigger
      ON mode_trigger.tgrelid = assign_trigger.tgrelid
    WHERE assign_trigger.tgrelid = 'public.bookings'::regclass
      AND assign_trigger.tgname = 'trg_assign_booking_service_snapshot'
      AND mode_trigger.tgname = 'trg_z_enforce_booking_talent_service_mode'
      AND assign_trigger.tgname < mode_trigger.tgname
      AND NOT assign_trigger.tgisinternal
      AND NOT mode_trigger.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Talent mode guard must run after service identity assignment';
  END IF;

  IF has_function_privilege('anon',
    'public.create_booking_for_service(uuid,public.booking_mode_type,timestamp with time zone,numeric,text,text)',
    'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous role must not execute exact service booking RPC';
  END IF;

  IF NOT has_function_privilege('authenticated',
    'public.create_booking_for_service(uuid,public.booking_mode_type,timestamp with time zone,numeric,text,text)',
    'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated role must be able to execute exact service booking RPC';
  END IF;
END;
$$;


-- Stage D.2: financial-consumer contract checks.
-- These are catalog/source-contract checks, not substitutes for runtime
-- concurrency and provider-callback tests in a disposable staging database.
DO $$
DECLARE
  v_validate_update TEXT;
  v_ledger_function TEXT;
  v_refund_function TEXT;
BEGIN
  -- The booking's money snapshots must remain protected by the existing
  -- booking update guard; service identity has its own dedicated guard above.
  IF to_regprocedure('public.validate_booking_update()') IS NULL THEN
    RAISE EXCEPTION 'Booking financial snapshot update guard is missing';
  END IF;

  v_validate_update := pg_get_functiondef('public.validate_booking_update()'::regprocedure);
  IF position('gross_amount' IN v_validate_update) = 0
     OR position('platform_fee_amount' IN v_validate_update) = 0
     OR position('talent_gross_share' IN v_validate_update) = 0
     OR position('hourly_rate_snapshot' IN v_validate_update) = 0 THEN
    RAISE EXCEPTION 'Booking financial snapshot fields are not protected by validate_booking_update()';
  END IF;

  -- Settlement must create financial ledgers from the frozen booking values,
  -- and the payment trigger/function must retain booking-keyed idempotency.
  IF to_regprocedure('public.auto_generate_booking_financial_ledgers()') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.payments'::regclass
         AND tgname = 'trg_auto_generate_booking_financial_ledgers'
         AND NOT tgisinternal
     ) THEN
    RAISE EXCEPTION 'Payment settlement ledger trigger/function is missing';
  END IF;

  v_ledger_function := pg_get_functiondef(
    'public.auto_generate_booking_financial_ledgers()'::regprocedure
  );
  IF position('gross_amount' IN v_ledger_function) = 0
     OR position('platform_fee_amount' IN v_ledger_function) = 0
     OR position('talent_gross_share' IN v_ledger_function) = 0
     OR position('ON CONFLICT (booking_id) DO NOTHING' IN v_ledger_function) = 0 THEN
    RAISE EXCEPTION 'Settlement ledger must use frozen booking amounts and booking-keyed idempotency';
  END IF;

  -- Refund/cancellation reversals are booking-linked and must remain guarded
  -- against duplicate reversal rows. This does NOT prove proportional partial
  -- refund allocation; that remains a separate finance-policy requirement.
  IF to_regprocedure('public.handle_booking_refund_financials()') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.bookings'::regclass
         AND tgname = 'trg_handle_booking_refund_financials'
         AND NOT tgisinternal
     ) THEN
    RAISE EXCEPTION 'Booking refund financial handler/trigger is missing';
  END IF;

  v_refund_function := pg_get_functiondef(
    'public.handle_booking_refund_financials()'::regprocedure
  );
  IF position('financial_adjustments_reversals' IN v_refund_function) = 0
     OR position('booking_id' IN v_refund_function) = 0 THEN
    RAISE EXCEPTION 'Refund financial handler no longer uses booking-linked reversal records';
  END IF;

  -- Payout completion must still be blocked when an allocated earning is
  -- disputed. Do not remove this safeguard during service-ID rollout.
  IF to_regprocedure('public.guard_payout_completion_during_dispute()') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.payout_requests'::regclass
         AND tgname = 'trg_guard_payout_completion_during_dispute'
         AND NOT tgisinternal
     ) THEN
    RAISE EXCEPTION 'Payout dispute guard is missing';
  END IF;
END;
$$;


-- Stage D.3: booking lifecycle, dispute and escrow release contract checks.
DO $$
DECLARE
  v_actor_guard TEXT;
  v_update_guard TEXT;
  v_completion_rpc TEXT;
  v_completion_trigger TEXT;
  v_escrow_release TEXT;
  v_expiry_function TEXT;
BEGIN
  IF to_regprocedure('public.guard_booking_status_actor()') IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_trigger
       WHERE tgrelid = 'public.bookings'::regclass
         AND tgname = 'trg_guard_booking_status_actor'
         AND NOT tgisinternal
     ) THEN
    RAISE EXCEPTION 'Booking status actor guard/trigger is missing';
  END IF;

  v_actor_guard := pg_get_functiondef('public.guard_booking_status_actor()'::regprocedure);
  IF position('customer_completed_at' IN v_actor_guard) = 0
     OR position('talent_completed_at' IN v_actor_guard) = 0
     OR position('disputed_hold' IN v_actor_guard) = 0
     OR position('reports_complaints' IN v_actor_guard) = 0 THEN
    RAISE EXCEPTION 'Booking actor guard no longer enforces two-party completion and active-report dispute hold';
  END IF;

  IF to_regprocedure('public.validate_booking_update()') IS NULL THEN
    RAISE EXCEPTION 'Booking transition validator is missing';
  END IF;
  v_update_guard := pg_get_functiondef('public.validate_booking_update()'::regprocedure);
  IF position('pending_payment' IN v_update_guard) = 0
     OR position('paid_held_in_escrow' IN v_update_guard) = 0
     OR position('confirmed_by_talent' IN v_update_guard) = 0
     OR position('in_progress' IN v_update_guard) = 0
     OR position('disputed_hold' IN v_update_guard) = 0
     OR position('cancelled_by_customer' IN v_update_guard) = 0
     OR position('expired' IN v_update_guard) = 0 THEN
    RAISE EXCEPTION 'Booking status transition allowlist is incomplete';
  END IF;

  IF to_regprocedure('public.confirm_booking_completion(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Two-party completion RPC is missing';
  END IF;
  v_completion_rpc := pg_get_functiondef('public.confirm_booking_completion(uuid)'::regprocedure);
  IF position('FOR UPDATE' IN v_completion_rpc) = 0
     OR position('customer_completed_at' IN v_completion_rpc) = 0
     OR position('talent_completed_at' IN v_completion_rpc) = 0 THEN
    RAISE EXCEPTION 'Completion RPC must lock booking and persist both participant confirmations';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.bookings'::regclass
      AND tgname = 'trg_set_booking_completion_timestamps'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Completion timestamp/escrow scheduling trigger is missing';
  END IF;
  v_completion_trigger := pg_get_functiondef('public.set_booking_completion_timestamps()'::regprocedure);
  IF position('escrow_release_scheduled_at' IN v_completion_trigger) = 0
     OR position('completion_confirmed_at' IN v_completion_trigger) = 0 THEN
    RAISE EXCEPTION 'Completion trigger must schedule escrow from the authoritative completion timestamp';
  END IF;

  IF to_regprocedure('public.process_escrow_release()') IS NULL THEN
    RAISE EXCEPTION 'Escrow release worker is missing';
  END IF;
  v_escrow_release := pg_get_functiondef('public.process_escrow_release()'::regprocedure);
  IF position('FOR UPDATE OF b SKIP LOCKED' IN v_escrow_release) = 0
     OR position('reports_complaints' IN v_escrow_release) = 0
     OR position('settled_held' IN v_escrow_release) = 0
     OR position('released_to_talent' IN v_escrow_release) = 0 THEN
    RAISE EXCEPTION 'Escrow release must lock bookings, skip active disputes and release only held payments';
  END IF;

  IF to_regprocedure('public.expire_stale_booking_reservations()') IS NULL THEN
    RAISE EXCEPTION 'Pending reservation expiry worker is missing';
  END IF;
  v_expiry_function := pg_get_functiondef('public.expire_stale_booking_reservations()'::regprocedure);
  IF position('pending_payment' IN v_expiry_function) = 0
     OR position('payment_expires_at' IN v_expiry_function) = 0
     OR position('expired' IN v_expiry_function) = 0 THEN
    RAISE EXCEPTION 'Reservation expiry must only expire overdue pending-payment bookings';
  END IF;
END;
$$;


-- Stage D.4: scoped Support dispute hold/restore must not become a broad Admin bypass.
DO $$
DECLARE
  v_actor_guard TEXT;
  v_update_guard TEXT;
BEGIN
  v_actor_guard := pg_get_functiondef('public.guard_booking_status_actor()'::regprocedure);
  v_update_guard := pg_get_functiondef('public.validate_booking_update()'::regprocedure);

  IF position('has_admin_permission(''support'')' IN v_actor_guard) = 0
     OR position('status_before_dispute' IN v_actor_guard) = 0
     OR position('reports_complaints' IN v_actor_guard) = 0 THEN
    RAISE EXCEPTION 'Actor guard must scope Support hold/restore to recorded state and active reports';
  END IF;

  IF position('has_admin_permission(''support'')' IN v_update_guard) = 0
     OR position('status_before_dispute' IN v_update_guard) = 0
     OR position('OLD.status_before_dispute' IN v_update_guard) = 0 THEN
    RAISE EXCEPTION 'Booking update validator must restrict Support restoration to the exact pre-dispute state';
  END IF;

  -- Finance may perform only two evidence-backed transitions: approve a
  -- matching settled manual payment, or mark a fully processed refund.
  IF position('has_admin_permission(''booking'')' IN v_actor_guard) > 0
     OR (
       position('has_admin_permission(''finance'')' IN v_actor_guard) > 0
       AND (
         position('NEW.status = ''paid_held_in_escrow''' IN v_actor_guard) = 0
         OR position('payment_status = ''settled_held''' IN v_actor_guard) = 0
         OR position('NEW.status = ''refunded''' IN v_actor_guard) = 0
         OR position('payment_status = ''refunded''' IN v_actor_guard) = 0
       )
     ) THEN
    RAISE EXCEPTION 'Finance actor transitions must be narrowly bound to settled payment/refund evidence';
  END IF;

  IF position('has_admin_permission(''booking'')' IN v_update_guard) > 0
     OR (
       position('has_admin_permission(''finance'')' IN v_update_guard) > 0
       AND (
         position('NEW.status = ''refunded''' IN v_update_guard) = 0
         OR position('payment_status = ''refunded''' IN v_update_guard) = 0
       )
     ) THEN
    RAISE EXCEPTION 'Finance booking validator exception must be limited to a fully processed refund';
  END IF;
END;
$$;


-- Stage D.5: cancellation/refund/payout allocation protection contract checks.
DO $$
DECLARE
  v_refund_guard TEXT;
  v_refund_processor TEXT;
  v_case_resolver TEXT;
  v_case_resolver_legacy TEXT;
  v_payout_allocator TEXT;
  v_payout_guard TEXT;
  v_payout_status TEXT;
BEGIN
  IF to_regprocedure('public.handle_booking_refund_financials()') IS NULL
     OR to_regprocedure('public.admin_process_refund(uuid, public.refund_status_type, text, text)') IS NULL
     OR to_regprocedure('public.admin_resolve_customer_cancellation_case(uuid, text, text, text, timestamp with time zone, text)') IS NULL
     OR to_regprocedure('public.allocate_payout_earnings_after_insert()') IS NULL
     OR to_regprocedure('public.guard_payout_completion_during_dispute()') IS NULL
     OR to_regprocedure('public.handle_payout_status_update()') IS NULL THEN
    RAISE EXCEPTION 'Required cancellation/refund/payout financial functions are missing';
  END IF;

  v_refund_guard := pg_get_functiondef('public.handle_booking_refund_financials()'::regprocedure);
  IF position('allocated_payout_amount' IN v_refund_guard) = 0
     OR position('paid_out_amount' IN v_refund_guard) = 0
     OR position('RAISE EXCEPTION' IN v_refund_guard) = 0
     OR position('disputed_hold' IN v_refund_guard) = 0 THEN
    RAISE EXCEPTION 'Refund reversal must hold retained cases and refuse to reverse reserved/paid Talent earnings';
  END IF;

  v_refund_processor := pg_get_functiondef('public.admin_process_refund(uuid, public.refund_status_type, text, text)'::regprocedure);
  IF position('FOR UPDATE' IN v_refund_processor) = 0
     OR position('v_already_processed' IN v_refund_processor) = 0
     OR position('provider_refund_id' IN v_refund_processor) = 0 THEN
    RAISE EXCEPTION 'Refund processor must lock payment/refund, reconcile cumulative refunds and record provider reference';
  END IF;

  v_case_resolver := pg_get_functiondef('public.admin_resolve_customer_cancellation_case(uuid, text, text, text, timestamp with time zone, text)'::regprocedure);
  v_case_resolver_legacy := pg_get_functiondef('public.admin_resolve_customer_cancellation_case_legacy(uuid, text, text, text, timestamp with time zone)'::regprocedure);
  IF position('refund_method' IN v_case_resolver) = 0
     OR position('admin_resolve_customer_cancellation_case_legacy' IN v_case_resolver) = 0
     OR position('allocated_payout_amount' IN v_case_resolver_legacy) = 0
     OR position('paid_out_amount' IN v_case_resolver_legacy) = 0
     OR position('refund_customer' IN v_case_resolver_legacy) = 0
     OR position('compensate_talent' IN v_case_resolver_legacy) = 0
     OR position('extend_hold' IN v_case_resolver_legacy) = 0 THEN
    RAISE EXCEPTION 'Cancellation case resolver must require refund method and preserve legacy Finance/payout guardrails';
  END IF;

  v_payout_allocator := pg_get_functiondef('public.allocate_payout_earnings_after_insert()'::regprocedure);
  IF position('FOR UPDATE' IN v_payout_allocator) = 0
     OR position('allocated_payout_amount' IN v_payout_allocator) = 0
     OR position('paid_out_amount' IN v_payout_allocator) = 0
     OR position('released_unreserved' IN v_payout_allocator) > 0 THEN
    RAISE EXCEPTION 'Payout allocation must lock earnings and reserve only unallocated unpaid balances';
  END IF;

  v_payout_guard := pg_get_functiondef('public.guard_payout_completion_during_dispute()'::regprocedure);
  IF position('disputed_hold' IN v_payout_guard) = 0
     OR position('completed_provider_confirmed' IN v_payout_guard) = 0 THEN
    RAISE EXCEPTION 'Payout completion must be blocked for dispute-held earning allocations';
  END IF;

  v_payout_status := pg_get_functiondef('public.handle_payout_status_update()'::regprocedure);
  IF position('released_unreserved' IN v_payout_status) = 0
     OR position('paid_out_amount' IN v_payout_status) = 0
     OR position('settled' IN v_payout_status) = 0 THEN
    RAISE EXCEPTION 'Payout failure must release reservations and successful payout must settle allocations';
  END IF;
END;
$$;



-- The UI capability snapshot must agree with the database Customer profile requirement.
DO $$
DECLARE
  v_access_snapshot_function TEXT;
BEGIN
  v_access_snapshot_function := pg_get_functiondef(
    'public.get_my_account_access_snapshot()'::regprocedure
  );
  IF position('public.customer_profiles' IN v_access_snapshot_function) = 0 THEN
    RAISE EXCEPTION 'Customer capability must require an existing Customer profile';
  END IF;
END;
$$;

-- Stage D.5: multi-profile booking authorization must not depend on primary users.role.
DO $$
DECLARE
  v_booking_function TEXT;
BEGIN
  v_booking_function := pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  );

  IF position('v_customer.role' IN v_booking_function) > 0
     OR position('v_talent.role' IN v_booking_function) > 0 THEN
    RAISE EXCEPTION 'Booking authorization must use profiles/capabilities, not the legacy primary users.role';
  END IF;

  IF position('public.customer_profiles' IN v_booking_function) = 0
     OR position('is_talent_publicly_visible' IN v_booking_function) = 0 THEN
    RAISE EXCEPTION 'Booking must require a real Customer profile and a publicly eligible Talent profile';
  END IF;

  IF position('is_verified_18' IN v_booking_function) = 0
     OR position('ktp_verification_status' IN v_booking_function) = 0
     OR position('account_status' IN v_booking_function) = 0 THEN
    RAISE EXCEPTION 'Multi-profile booking must retain account, age and KTP eligibility checks';
  END IF;
END;
$$;
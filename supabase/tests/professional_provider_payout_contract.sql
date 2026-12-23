-- Contract checks for the Professional Provider payout migrations.
-- Run only after the full migration chain is applied to a disposable/staging DB.
DO $test$
DECLARE
  v_request text;
  v_admin text;
  v_policy_count integer;
  v_release_gate_blocked boolean := false;
  v_report_validation text;
  v_admin_resolution text;
  v_snapshot_guard text;
BEGIN
  IF to_regclass('public.professional_provider_earnings') IS NULL
     OR to_regclass('public.professional_provider_payout_requests') IS NULL
     OR to_regclass('public.professional_provider_payout_allocations') IS NULL
     OR to_regclass('public.professional_provider_payout_status_history') IS NULL THEN
    RAISE EXCEPTION 'Professional Provider payout tables are missing.';
  END IF;

  IF NOT (
    SELECT relrowsecurity FROM pg_class
    WHERE oid = 'public.professional_provider_earnings'::regclass
  ) OR NOT (
    SELECT relrowsecurity FROM pg_class
    WHERE oid = 'public.professional_provider_payout_requests'::regclass
  ) OR NOT (
    SELECT relrowsecurity FROM pg_class
    WHERE oid = 'public.professional_provider_payout_allocations'::regclass
  ) OR NOT (
    SELECT relrowsecurity FROM pg_class
    WHERE oid = 'public.professional_provider_payout_status_history'::regclass
  ) THEN
    RAISE EXCEPTION 'Every Professional Provider finance table must enforce RLS.';
  END IF;

  IF has_table_privilege('authenticated', 'public.professional_provider_earnings', 'INSERT')
     OR has_table_privilege('authenticated', 'public.professional_provider_earnings', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.professional_provider_earnings', 'DELETE')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_requests', 'INSERT')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_requests', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_requests', 'DELETE')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_allocations', 'INSERT')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_allocations', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.professional_provider_payout_allocations', 'DELETE') THEN
    RAISE EXCEPTION 'Authenticated clients must not write directly to Professional Provider finance tables.';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.professional_provider_earnings', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.professional_provider_payout_requests', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.professional_provider_payout_allocations', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.professional_provider_payout_status_history', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated read grants required for owner/Finance RLS policies are missing.';
  END IF;

  IF has_function_privilege('anon', 'public.request_professional_provider_payout(bigint,text,text,text,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.request_professional_provider_payout(bigint,text,text,text,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_process_professional_provider_payout(uuid,text,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.admin_process_professional_provider_payout(uuid,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Payout RPC execution grants are too broad or missing.';
  END IF;

  SELECT pg_get_functiondef('public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure)
  INTO v_request;
  SELECT pg_get_functiondef('public.admin_process_professional_provider_payout(uuid,text,text,text)'::regprocedure)
  INTO v_admin;

  IF position('SECURITY DEFINER' IN upper(v_request)) = 0
     OR position('SET search_path TO ''''' IN v_request) = 0
     OR position('FOR UPDATE' IN upper(v_request)) = 0
     OR position('idempotency_key' IN v_request) = 0
     OR position('partially_paid' IN v_request) = 0
     OR position('user_identities' IN v_request) = 0
     OR position('full_legal_name' IN v_request) = 0 THEN
    RAISE EXCEPTION 'Provider payout RPC must keep hardened execution, locking, retry safety, partial balance handling and verified bank-holder matching.';
  END IF;

  IF position('public.has_admin_permission(''finance'')' IN v_admin) = 0
     OR position('disputed_hold' IN v_admin) = 0
     OR position('reports_complaints' IN v_admin) = 0
     OR position('professional_service' IN v_admin) = 0
     OR position('professional_provider_id_snapshot' IN v_admin) = 0
     OR position('service_provider_id' IN v_admin) = 0
     OR position('completed' IN v_admin) = 0
     OR position('transfer_reference' IN v_admin) = 0
     OR position('FOR UPDATE' IN upper(v_admin)) = 0
     OR position('status = ''released''' IN v_admin) = 0 THEN
    RAISE EXCEPTION 'Finance Admin payout RPC must enforce role, booking/dispute checks, transfer reference, row locks and failure release.';
  END IF;

  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN (
      'professional_provider_earnings',
      'professional_provider_payout_requests',
      'professional_provider_payout_allocations',
      'professional_provider_payout_status_history'
    )
    AND cmd <> 'SELECT';

  IF v_policy_count <> 0 THEN
    RAISE EXCEPTION 'Professional Provider finance tables must not expose direct client write policies.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_payout_requests'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) ILIKE '%provider_id, idempotency_key%'
  ) THEN
    RAISE EXCEPTION 'Provider-scoped payout idempotency constraint is missing.';
  END IF;

  IF to_regprocedure('public.prevent_unreleased_professional_booking()') IS NULL
     OR has_function_privilege('authenticated', 'public.prevent_unreleased_professional_booking()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.prevent_unreleased_professional_booking()', 'EXECUTE')
     OR NOT EXISTS (
       SELECT 1
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relname = 'bookings'
         AND t.tgname = 'a_prevent_unreleased_professional_booking'
         AND NOT t.tgisinternal
         AND t.tgenabled = 'O'
     )
     OR position('Booking Jasa Profesional belum dibuka' IN
          pg_get_functiondef('public.prevent_unreleased_professional_booking()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Professional booking release gate must block premature checkout and remain non-callable through the Data API.';
  END IF;

  BEGIN
    INSERT INTO public.bookings (booking_kind) VALUES ('professional_service');
  EXCEPTION
    WHEN SQLSTATE '55000' THEN
      IF position('Booking Jasa Profesional belum dibuka' IN SQLERRM) = 0 THEN
        RAISE EXCEPTION 'Professional booking gate returned an unexpected rejection: %', SQLERRM;
      END IF;
      v_release_gate_blocked := true;
    WHEN OTHERS THEN
      RAISE EXCEPTION 'Professional booking was not rejected by the release gate: %', SQLERRM;
  END;

  IF NOT v_release_gate_blocked THEN
    RAISE EXCEPTION 'Professional booking release gate did not reject a professional booking insert.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'bookings'
      AND t.tgname = 'a_prevent_professional_booking_snapshot_mutation'
      AND NOT t.tgisinternal
      AND t.tgenabled = 'O'
  ) THEN
    RAISE EXCEPTION 'Professional booking participant, schedule, pricing and scope snapshots must be immutable after creation.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.professional_provider_earnings'::regclass
      AND conname = 'professional_provider_earnings_platform_fee_check'
      AND position('round(' IN lower(pg_get_constraintdef(oid))) > 0
      AND position('floor(' IN lower(pg_get_constraintdef(oid))) = 0
  ) THEN
    RAISE EXCEPTION 'The 20 percent YUKU platform fee constraint must use the same integer rounding as the legacy booking ledger.';
  END IF;

  IF position('professional_service' IN lower(pg_get_functiondef('public.process_escrow_release()'::regprocedure))) = 0
     OR position('professional_provider_earnings' IN pg_get_functiondef('public.process_escrow_release()'::regprocedure)) = 0
     OR position('talent_earnings' IN pg_get_functiondef('public.process_escrow_release()'::regprocedure)) = 0
     OR position('professional_provider_id_snapshot' IN pg_get_functiondef('public.process_escrow_release()'::regprocedure)) = 0
     OR position('reports_complaints' IN pg_get_functiondef('public.process_escrow_release()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Escrow release must route Professional Services to the snapshotted provider ledger and preserve legacy Talent behavior with dispute checks.';
  END IF;

  IF position('professional_service' IN lower(pg_get_functiondef('public.auto_generate_booking_financial_ledgers()'::regprocedure))) = 0 THEN
    RAISE EXCEPTION 'Payment ledger bridge missing Professional Services branch.';
  END IF;
  IF position('professional_provider_earnings' IN lower(pg_get_functiondef('public.auto_generate_booking_financial_ledgers()'::regprocedure))) = 0 THEN
    RAISE EXCEPTION 'Payment ledger bridge missing Professional Provider earnings target.';
  END IF;
  IF position('professional_provider_id_snapshot' IN lower(pg_get_functiondef('public.auto_generate_booking_financial_ledgers()'::regprocedure))) = 0 THEN
    RAISE EXCEPTION 'Payment ledger bridge missing immutable provider snapshot validation.';
  END IF;
  IF position('talent_earnings' IN lower(pg_get_functiondef('public.auto_generate_booking_financial_ledgers()'::regprocedure))) = 0 THEN
    RAISE EXCEPTION 'Payment ledger bridge must preserve legacy Talent ledger branch.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'professional_provider_earnings_one_per_booking'
      AND indexdef ILIKE '%UNIQUE%'
  ) THEN
    RAISE EXCEPTION 'Professional Provider earnings must have a unique booking_id index for settlement idempotency.';
  END IF;

  SELECT pg_get_functiondef('public.validate_booking_report_and_hold()'::regprocedure)
  INTO v_report_validation;
  SELECT pg_get_functiondef('public.admin_resolve_report(uuid,public.report_status_type,text,boolean)'::regprocedure)
  INTO v_admin_resolution;
  SELECT pg_get_functiondef('public.prevent_professional_booking_snapshot_mutation()'::regprocedure)
  INTO v_snapshot_guard;

  IF position('professional_provider_id_snapshot' IN v_report_validation) = 0
     OR position('professional_service' IN v_report_validation) = 0
     OR position('professional_provider_id_snapshot' IN v_admin_resolution) = 0
     OR position('professional_provider_earnings' IN v_admin_resolution) = 0
     OR position('disputed_available_amount' IN v_admin_resolution) = 0
     OR position('professional_scope_snapshot' IN v_snapshot_guard) = 0
     OR position('professional_provider_id_snapshot' IN v_snapshot_guard) = 0
     OR NOT EXISTS (
       SELECT 1
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relname = 'reports_complaints'
         AND t.tgname = 'trg_hold_professional_provider_earnings_when_reported'
         AND NOT t.tgisinternal
         AND t.tgenabled = 'O'
     ) THEN
    RAISE EXCEPTION 'Professional booking reports must validate the snapshotted provider and hold/restore provider earnings through Admin resolution.';
  END IF;
END;
$test$;

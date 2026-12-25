-- Regression contract: keep the established Activity lifecycle intact while
-- Professional booking/payment/refund/chat/review paths remain explicitly blocked.
DO $contract$
DECLARE
  v_required record;
  v_missing text[] := ARRAY[]::text[];
  v_disabled text[] := ARRAY[]::text[];
BEGIN
  -- Activity-only consumers must remain installed and enabled. The future
  -- Professional release must replace these with explicit kind-aware branches,
  -- not remove them or weaken their Activity behavior.
  FOR v_required IN
    SELECT * FROM (VALUES
      ('bookings', 'trg_assign_booking_service_snapshot'),
      ('bookings', 'trg_calculate_booking_financials'),
      ('bookings', 'trg_enforce_activity_category_booking_mode'),
      ('bookings', 'trg_enforce_approved_talent_service_for_booking'),
      ('bookings', 'trg_enforce_booking_session_start_window'),
      ('bookings', 'trg_enforce_talent_booking_acceptance_window'),
      ('bookings', 'trg_enforce_talent_booking_accepting_flag'),
      ('bookings', 'trg_enforce_talent_booking_availability'),
      ('bookings', 'trg_enforce_talent_minimum_booking_hours'),
      ('bookings', 'trg_guard_booking_talent_availability'),
      ('bookings', 'trg_handle_booking_refund_financials'),
      ('bookings', 'trg_notify_admin_on_new_booking'),
      ('bookings', 'trg_notify_booking_status_change'),
      ('bookings', 'trg_set_booking_completion_timestamps'),
      ('bookings', 'trg_validate_booking_update'),
      ('bookings', 'trg_z_enforce_booking_talent_service_mode'),
      ('payments', 'trg_auto_generate_booking_financial_ledgers'),
      ('payout_requests', 'trg_allocate_payout_earnings_after_insert'),
      ('payout_requests', 'trg_handle_payout_status_update'),
      ('reviews', 'trg_sync_talent_rating_stats'),
      ('reviews', 'trg_validate_review_insert')
    ) AS required(table_name, trigger_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = v_required.table_name
        AND t.tgname = v_required.trigger_name
        AND NOT t.tgisinternal
    ) THEN
      v_missing := array_append(v_missing, v_required.table_name || '.' || v_required.trigger_name);
    ELSIF NOT EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = v_required.table_name
        AND t.tgname = v_required.trigger_name
        AND NOT t.tgisinternal
        AND t.tgenabled <> 'D'
    ) THEN
      v_disabled := array_append(v_disabled, v_required.table_name || '.' || v_required.trigger_name);
    END IF;
  END LOOP;

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'Required Activity lifecycle triggers are missing: %', array_to_string(v_missing, ', ');
  END IF;
  IF cardinality(v_disabled) > 0 THEN
    RAISE EXCEPTION 'Required Activity lifecycle triggers are disabled: %', array_to_string(v_disabled, ', ');
  END IF;


  -- Activity-only trigger functions must branch on booking kind before
  -- reading nullable Activity fields or legacy Talent tables.
  FOR v_required IN
    SELECT * FROM (VALUES
      ('public.enforce_activity_category_booking_mode()', 'booking_kind'),
      ('public.enforce_talent_booking_availability()', 'booking_kind'),
      ('public.enforce_talent_minimum_booking_hours()', 'booking_kind'),
      ('private.guard_booking_talent_availability()', 'booking_kind'),
      ('public.enforce_booking_talent_service_mode()', 'booking_kind'),
      ('public.enforce_booking_session_start_window()', 'professional_schedule_start_at'),
      ('public.enforce_talent_booking_acceptance_window()', 'professional_schedule_start_at')
    ) AS required(function_signature, required_fragment)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE p.prokind = 'f'
        AND (n.nspname || '.' || p.proname || '()') = v_required.function_signature
        AND pg_get_functiondef(p.oid) ILIKE '%' || v_required.required_fragment || '%'
        AND pg_get_functiondef(p.oid) ILIKE '%professional_service%'
    ) THEN
      RAISE EXCEPTION 'Professional kind-aware trigger branch missing in %', v_required.function_signature;
    END IF;
  END LOOP;

  IF position('public.indonesia_timezone_for_city(tp.city)' in
       pg_get_functiondef('public.enforce_talent_booking_availability()'::regprocedure)) = 0
     OR position('NEW.start_time AT TIME ZONE v_timezone' in
       pg_get_functiondef('public.enforce_talent_booking_availability()'::regprocedure)) = 0
     OR position('NEW.end_time AT TIME ZONE v_timezone' in
       pg_get_functiondef('public.enforce_talent_booking_availability()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Activity availability must retain Talent-local timezone handling.';
  END IF;

  -- Fail-closed gates must remain enabled until the dedicated Professional
  -- booking and downstream lifecycle have passed end-to-end regression.
  FOR v_required IN
    SELECT * FROM (VALUES
      ('bookings', 'trg_guard_professional_booking_creation_disabled'),
      ('bookings', 'trg_guard_professional_booking_completion_disabled'),
      ('payments', 'trg_guard_activity_only_payment_rows'),
      ('refunds', 'trg_guard_activity_only_refund_rows'),
      ('booking_messages', 'trg_guard_activity_only_booking_message_rows'),
      ('reviews', 'trg_validate_review_insert')
    ) AS required(table_name, trigger_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = v_required.table_name
        AND t.tgname = v_required.trigger_name
        AND NOT t.tgisinternal
        AND t.tgenabled <> 'D'
    ) THEN
      RAISE EXCEPTION 'Professional fail-closed gate %.% is missing or disabled.',
        v_required.table_name, v_required.trigger_name;
    END IF;
  END LOOP;

  -- These legacy fields are nullable at the table level so Professional rows
  -- can omit them. Activity rows must still provide all seven fields through
  -- the validated kind-aware CHECK constraint; Professional rows must omit them.
  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'bookings'
      AND column_name = ANY (ARRAY[
        'activity_category_id', 'booking_mode', 'start_time', 'end_time',
        'duration_hours', 'meeting_location_name', 'hourly_rate_snapshot'
      ])
  ) <> 7 THEN
    RAISE EXCEPTION 'Legacy Activity booking columns must remain present.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.bookings'::regclass
      AND c.conname = 'bookings_activity_fields_required_check'
      AND c.contype = 'c'
      AND c.convalidated IS TRUE
      AND pg_get_constraintdef(c.oid) ILIKE '%booking_kind%activity%'
      AND pg_get_constraintdef(c.oid) ILIKE '%activity_category_id%'
      AND pg_get_constraintdef(c.oid) ILIKE '%booking_mode%'
      AND pg_get_constraintdef(c.oid) ILIKE '%start_time%'
      AND pg_get_constraintdef(c.oid) ILIKE '%end_time%'
      AND pg_get_constraintdef(c.oid) ILIKE '%duration_hours%'
      AND pg_get_constraintdef(c.oid) ILIKE '%meeting_location_name%'
      AND pg_get_constraintdef(c.oid) ILIKE '%hourly_rate_snapshot%'
  ) THEN
    RAISE EXCEPTION 'Activity booking required fields are not enforced by a validated kind-aware constraint.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.bookings'::regclass
      AND c.conname = 'bookings_professional_fields_exclude_activity_check'
      AND c.contype = 'c'
      AND c.convalidated IS TRUE
  ) THEN
    RAISE EXCEPTION 'Professional bookings must be prevented from populating Activity-only fields.';
  END IF;
END;
$contract$;

-- Contract test for the additive, fail-closed professional booking foundation.
DO $test$
DECLARE
  v_default text;
  v_not_null boolean;
  v_trigger_count integer;
  v_function text;
  v_completion_function text;
  v_required_trigger record;
  v_activity_constraint text;
  v_required_activity_column text;
BEGIN
  -- Professional rows intentionally leave Activity-only columns NULL.
  -- Preserve Activity requirements with a booking_kind-aware CHECK constraint,
  -- rather than global NOT NULL constraints that would reject Professional rows.
  SELECT pg_get_constraintdef(oid)
    INTO v_activity_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.bookings'::regclass
    AND conname = 'bookings_activity_fields_required_check'
    AND convalidated IS TRUE;

  IF v_activity_constraint IS NULL THEN
    RAISE EXCEPTION 'Kind-aware Activity required-fields constraint is missing or not validated.';
  END IF;

  FOREACH v_required_activity_column IN ARRAY ARRAY[
    'activity_category_id',
    'booking_mode',
    'start_time',
    'end_time',
    'duration_hours',
    'meeting_location_name',
    'hourly_rate_snapshot'
  ]
  LOOP
    IF v_activity_constraint NOT ILIKE '%' || v_required_activity_column || '%' THEN
      RAISE EXCEPTION
        'Kind-aware Activity constraint does not protect required column %.',
        v_required_activity_column;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_professional_fields_exclude_activity_check'
      AND convalidated IS TRUE
  ) THEN
    RAISE EXCEPTION 'Professional rows must be constrained from setting Activity-only fields.';
  END IF;

  SELECT column_default, is_nullable = 'NO'
    INTO v_default, v_not_null
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'bookings'
    AND column_name = 'booking_kind';

  IF v_default IS NULL
     OR v_default NOT ILIKE '%activity%'
     OR v_not_null IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Existing/new activity bookings must default to booking_kind=activity and be NOT NULL.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_booking_kind_check'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_professional_service_fk'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_professional_service_snapshot_check'
  ) THEN
    RAISE EXCEPTION 'Professional booking discriminator or service snapshot constraints are missing.';
  END IF;

  SELECT count(*) INTO v_trigger_count
  FROM pg_trigger
  WHERE tgrelid = 'public.bookings'::regclass
    AND NOT tgisinternal
    AND tgname = 'trg_guard_professional_booking_creation_disabled'
    AND tgenabled <> 'D';

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Professional booking creation guard is missing or disabled.';
  END IF;

  SELECT pg_get_functiondef(
    'public.guard_professional_booking_creation_disabled()'::regprocedure
  ) INTO v_function;

  IF v_function IS NULL
     OR v_function NOT ILIKE '%professional_service%'
     OR v_function NOT ILIKE '%55000%'
     OR v_function NOT ILIKE '%OLD.booking_kind%' THEN
    RAISE EXCEPTION 'Professional booking guard does not fail closed.';
  END IF;

  IF has_function_privilege('anon',
       'public.guard_professional_booking_creation_disabled()', 'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.guard_professional_booking_creation_disabled()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Clients must not execute trigger function directly.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.bookings'::regclass
      AND NOT tgisinternal
      AND tgname = 'trg_guard_professional_booking_completion_disabled'
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Professional completion guard is missing or disabled.';
  END IF;

  SELECT pg_get_functiondef(
    'public.guard_professional_booking_completion_disabled()'::regprocedure
  ) INTO v_completion_function;

  IF v_completion_function IS NULL
     OR v_completion_function NOT ILIKE '%professional_service%'
     OR v_completion_function NOT ILIKE '%completed%'
     OR v_completion_function NOT ILIKE '%55000%'
     OR v_completion_function NOT ILIKE '%admin_approved_pending_finance%'
     OR v_completion_function NOT ILIKE '%OLD.status%' THEN
    RAISE EXCEPTION 'Professional completion guard does not enforce the Finance approval gate.';
  END IF;

  IF has_function_privilege('anon',
       'public.guard_professional_booking_completion_disabled()', 'EXECUTE')
     OR has_function_privilege('authenticated',
       'public.guard_professional_booking_completion_disabled()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Clients must not execute completion trigger function directly.';
  END IF;

  -- Protect the established activity transaction path while the new kind is additive.
  FOR v_required_trigger IN
    SELECT * FROM (VALUES
      ('bookings', 'trg_calculate_booking_financials'),
      ('bookings', 'trg_enforce_activity_category_booking_mode'),
      ('bookings', 'trg_enforce_approved_talent_service_for_booking'),
      ('bookings', 'trg_handle_booking_refund_financials'),
      ('payments', 'trg_auto_generate_booking_financial_ledgers'),
      ('payout_requests', 'trg_allocate_payout_earnings_after_insert'),
      ('payout_requests', 'trg_handle_payout_status_update')
    ) AS required(table_name, trigger_name)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = v_required_trigger.table_name
        AND t.tgname = v_required_trigger.trigger_name
        AND NOT t.tgisinternal
        AND t.tgenabled <> 'D'
    ) THEN
      RAISE EXCEPTION 'Existing activity lifecycle trigger %.% is missing or disabled.',
        v_required_trigger.table_name, v_required_trigger.trigger_name;
    END IF;
  END LOOP;
END;
$test$;

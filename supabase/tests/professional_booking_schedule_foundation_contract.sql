-- Contract checks for the isolated Professional schedule foundation.
-- Read-only: this test creates no fixtures and changes no application data.
DO $$
DECLARE
  v_def text;
  v_rls boolean;
  v_count integer;
BEGIN
  IF to_regclass('public.professional_booking_schedules') IS NULL THEN
    RAISE EXCEPTION 'Professional schedule ledger is missing.';
  END IF;

  SELECT relrowsecurity INTO v_rls
  FROM pg_class WHERE oid='public.professional_booking_schedules'::regclass;
  IF NOT v_rls THEN
    RAISE EXCEPTION 'Professional schedule ledger must have RLS enabled.';
  END IF;

  SELECT count(*) INTO v_count
  FROM information_schema.columns
  WHERE table_schema='public' AND table_name='bookings'
    AND column_name IN (
      'professional_schedule_start_at',
      'professional_schedule_end_at',
      'professional_schedule_timezone'
    );
  IF v_count <> 3 THEN
    RAISE EXCEPTION 'Professional schedule snapshots are incomplete.';
  END IF;

  SELECT pg_get_constraintdef(oid) INTO v_def
  FROM pg_constraint
  WHERE conrelid='public.professional_booking_schedules'::regclass
    AND conname='professional_booking_schedules_no_overlap';
  IF v_def IS NULL
     OR position('EXCLUDE' IN upper(v_def)) = 0
     OR position('provider_user_id' IN v_def) = 0
     OR position('tstzrange' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Provider overlap exclusion constraint is missing or malformed.';
  END IF;

  SELECT pg_get_functiondef('public.sync_professional_booking_schedule()'::regprocedure)
    INTO v_def;
  IF position('professional_service' IN v_def) = 0
     OR position('professional_booking_schedules' IN v_def) = 0
     OR position('pg_timezone_names' IN v_def) = 0
     OR position('Snapshot penyedia dan jadwal' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Schedule synchronization is missing kind isolation, timezone validation, or snapshot immutability.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.bookings'::regclass
      AND tgname='trg_sync_professional_booking_schedule'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Professional schedule synchronization trigger is missing.';
  END IF;

  IF has_table_privilege('anon','public.professional_booking_schedules','SELECT')
     OR has_table_privilege('authenticated','public.professional_booking_schedules','SELECT') THEN
    RAISE EXCEPTION 'Professional schedule ledger must not be directly readable by client roles.';
  END IF;

  -- Activity's established no-schedule fallback remains open booking.
  SELECT pg_get_functiondef('public.enforce_talent_booking_availability()'::regprocedure)
    INTO v_def;
  IF position('IF NOT v_has_any_schedule THEN' IN v_def) = 0
     OR position('RETURN NEW;' IN substring(
          v_def FROM position('IF NOT v_has_any_schedule THEN' IN v_def)
        )) = 0
     OR position('IF NOT v_has_any_schedule THEN' IN v_def)
        > position('v_start_local := NEW.start_time' IN v_def) THEN
    RAISE EXCEPTION 'Activity bookings without configured availability must retain the open-booking fallback before schedule-window validation.';
  END IF;

  -- The schedule foundation must never change the existing Activity overlap model.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.bookings'::regclass
      AND conname='bookings_no_overlapping_active_talent'
  ) THEN
    RAISE EXCEPTION 'Existing Activity overlap constraint is missing.';
  END IF;
END;
$$;

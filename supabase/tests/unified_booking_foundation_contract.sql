-- Professional booking checkout remains intentionally disabled until the provider-beneficiary payout lifecycle is implemented and validated.
-- Contract for the additive unified-booking foundation.
-- This is intentionally a schema-safety test, not a professional checkout test.
DO $test$
DECLARE
  v_default text;
  v_not_null boolean;
  v_constraint text;
BEGIN
  IF to_regclass('public.bookings') IS NULL
     OR to_regclass('public.professional_talent_services') IS NULL THEN
    RAISE EXCEPTION 'Unified booking prerequisites are missing.';
  END IF;

  SELECT cols.column_default, a.attnotnull
    INTO v_default, v_not_null
  FROM information_schema.columns cols
  JOIN pg_attribute a
    ON a.attrelid = 'public.bookings'::regclass
   AND a.attname = cols.column_name
   AND NOT a.attisdropped
  WHERE cols.table_schema = 'public'
    AND cols.table_name = 'bookings'
    AND cols.column_name = 'booking_kind';

  IF v_default IS NULL OR position('activity' IN v_default) = 0 OR NOT v_not_null THEN
    RAISE EXCEPTION 'booking_kind must default to activity and be NOT NULL.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bookings WHERE booking_kind IS DISTINCT FROM 'activity'
  ) THEN
    RAISE EXCEPTION 'Existing bookings must remain activity bookings during the additive phase.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_booking_kind_check'
      AND contype = 'c'
  ) THEN
    RAISE EXCEPTION 'booking_kind allowlist constraint is missing.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_professional_service_fk'
      AND contype = 'f'
      AND confrelid = 'public.professional_talent_services'::regclass
  ) THEN
    RAISE EXCEPTION 'Professional listing foreign key is missing.';
  END IF;

  SELECT pg_get_constraintdef(oid)
    INTO v_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.bookings'::regclass
    AND conname = 'bookings_professional_service_snapshot_check';

  IF v_constraint IS NULL
     OR position('professional_service' IN v_constraint) = 0
     OR position('professional_talent_service_id' IN v_constraint) = 0
     OR position('professional_unit_rate_snapshot' IN v_constraint) = 0 THEN
    RAISE EXCEPTION 'Professional snapshot completeness constraint is missing or incomplete.';
  END IF;

  -- Critical legacy requirements must not be relaxed in this phase.
  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY[
      'activity_category_id',
      'booking_mode',
      'start_time',
      'end_time',
      'duration_hours',
      'meeting_location_name',
      'hourly_rate_snapshot'
    ]) AS required_column(name)
    JOIN pg_attribute a
      ON a.attrelid = 'public.bookings'::regclass
     AND a.attname = required_column.name
     AND NOT a.attisdropped
    WHERE NOT a.attnotnull
  ) OR (
    SELECT count(*)
    FROM unnest(ARRAY[
      'activity_category_id',
      'booking_mode',
      'start_time',
      'end_time',
      'duration_hours',
      'meeting_location_name',
      'hourly_rate_snapshot'
    ]) AS required_column(name)
    JOIN pg_attribute a
      ON a.attrelid = 'public.bookings'::regclass
     AND a.attname = required_column.name
     AND NOT a.attisdropped
  ) <> 7 THEN
    RAISE EXCEPTION 'Legacy activity NOT NULL contract changed; professional rows are not ready for insertion.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'bookings'
      AND indexname = 'idx_bookings_booking_kind_created_at'
  ) THEN
    RAISE EXCEPTION 'Unified booking-kind lookup index is missing.';
  END IF;
END;
$test$;

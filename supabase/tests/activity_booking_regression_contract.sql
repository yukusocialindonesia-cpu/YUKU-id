-- Regression contract: additive professional-service work must not alter
-- the existing activity booking path or relax its required activity fields.
DO $test$
DECLARE
  v_default text;
  v_not_null_count integer;
  v_create_booking text;
  v_guard_count integer;
BEGIN
  SELECT pg_get_expr(d.adbin, d.adrelid)
    INTO v_default
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE n.nspname = 'public'
    AND c.relname = 'bookings'
    AND a.attname = 'booking_kind'
    AND NOT a.attisdropped;

  IF v_default IS NULL OR v_default NOT ILIKE '%activity%' THEN
    RAISE EXCEPTION 'New bookings must continue defaulting to the existing activity kind.';
  END IF;

  SELECT count(*) INTO v_not_null_count
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = 'bookings'
    AND a.attname IN (
      'activity_category_id',
      'start_time',
      'end_time',
      'duration_hours',
      'hourly_rate_snapshot'
    )
    AND a.attnotnull
    AND NOT a.attisdropped;

  IF v_not_null_count <> 5 THEN
    RAISE EXCEPTION 'Legacy activity booking required fields were relaxed; expected 5 NOT NULL fields, found %.', v_not_null_count;
  END IF;

  SELECT string_agg(pg_get_functiondef(p.oid), E'\n')
    INTO v_create_booking
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'create_booking';

  IF v_create_booking IS NULL
     OR v_create_booking NOT ILIKE '%activity_category_id%'
     OR v_create_booking NOT ILIKE '%talent_services%' THEN
    RAISE EXCEPTION 'Existing activity create_booking() contract is missing or no longer references its legacy activity service path.';
  END IF;

  SELECT count(*) INTO v_guard_count
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.bookings'::regclass
    AND NOT t.tgisinternal
    AND t.tgname = 'trg_guard_professional_booking_creation_disabled';

  IF v_guard_count <> 1 THEN
    RAISE EXCEPTION 'Professional booking must remain blocked until the shared transaction lifecycle is complete.';
  END IF;
END;
$test$;

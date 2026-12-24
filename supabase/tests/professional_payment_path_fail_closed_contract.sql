-- Professional payment path remains fail-closed until the complete lifecycle is released.
DO $$
DECLARE
  v_definition text;
  v_trigger_count integer;
  v_trigger_name text;
  v_table_name text;
BEGIN
  IF to_regprocedure('public.guard_activity_only_booking_payment_path()') IS NULL THEN
    RAISE EXCEPTION 'Activity-only payment guard function is missing.';
  END IF;

  SELECT pg_get_functiondef('public.guard_activity_only_booking_payment_path()'::regprocedure)
    INTO v_definition;

  IF position('SECURITY DEFINER' IN upper(v_definition)) = 0
     OR position('search_path' IN lower(v_definition)) = 0
     OR position('booking_kind' IN v_definition) = 0
     OR position('activity' IN v_definition) = 0
     OR position('NEW.payment_route' IN v_definition) = 0
     OR position('NEW.booking_id' IN v_definition) = 0
     OR position('NEW.status IS DISTINCT FROM OLD.status' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Payment guard is missing its fixed search path or booking-kind checks.';
  END IF;

  IF has_function_privilege('anon', 'public.guard_activity_only_booking_payment_path()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.guard_activity_only_booking_payment_path()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Trigger guard must not be directly executable by browser roles.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    WHERE t.tgrelid = 'public.bookings'::regclass
      AND t.tgname = 'trg_guard_activity_only_booking_payment_route'
      AND NOT t.tgisinternal
      AND position('status' IN pg_get_triggerdef(t.oid)) > 0
  ) THEN
    RAISE EXCEPTION 'Professional booking status transitions are not guarded.';
  END IF;

  FOREACH v_table_name IN ARRAY ARRAY[
    'bookings',
    'payments',
    'qris_payment_submissions',
    'bank_transfer_submissions'
  ] LOOP
    SELECT count(*)::integer
      INTO v_trigger_count
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = v_table_name
      AND NOT t.tgisinternal
      AND t.tgfoid = 'public.guard_activity_only_booking_payment_path()'::regprocedure;

    IF v_trigger_count <> 1 THEN
      RAISE EXCEPTION 'Expected exactly one Professional payment guard on public.%, found %.',
        v_table_name, v_trigger_count;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.payments p
    JOIN public.bookings b ON b.id = p.booking_id
    WHERE b.booking_kind IS DISTINCT FROM 'activity'
  ) THEN
    RAISE EXCEPTION 'Unexpected Professional payment rows exist while Professional checkout is disabled.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.qris_payment_submissions s
    JOIN public.bookings b ON b.id = s.booking_id
    WHERE b.booking_kind IS DISTINCT FROM 'activity'
  ) OR EXISTS (
    SELECT 1
    FROM public.bank_transfer_submissions s
    JOIN public.bookings b ON b.id = s.booking_id
    WHERE b.booking_kind IS DISTINCT FROM 'activity'
  ) THEN
    RAISE EXCEPTION 'Unexpected Professional payment proof submissions exist while Professional checkout is disabled.';
  END IF;
END;
$$;

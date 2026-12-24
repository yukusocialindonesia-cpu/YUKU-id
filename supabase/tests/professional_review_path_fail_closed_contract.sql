-- Professional review creation stays fail-closed; Activity review semantics remain intact.
DO $$
DECLARE
  v_definition text;
  v_trigger_count integer;
BEGIN
  IF to_regprocedure('public.validate_review_insert()') IS NULL THEN
    RAISE EXCEPTION 'Review validation trigger function is missing.';
  END IF;

  SELECT pg_get_functiondef('public.validate_review_insert()'::regprocedure)
    INTO v_definition;

  IF position('SECURITY DEFINER' IN upper(v_definition)) = 0
     OR position('search_path' IN lower(v_definition)) = 0
     OR position('booking_kind' IN v_definition) = 0
     OR position('IS DISTINCT FROM ''activity''' IN v_definition) = 0
     OR position('Ulasan Jasa Profesional belum tersedia.' IN v_definition) = 0
     OR position('v_booking.customer_id <> NEW.customer_id' IN v_definition) = 0
     OR position('v_booking.talent_id <> NEW.talent_id' IN v_definition) = 0
     OR position('v_booking.status <> ''completed''' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Review guard must reject Professional rows and preserve Activity ownership/completion checks.';
  END IF;

  IF has_function_privilege('anon', 'public.validate_review_insert()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.validate_review_insert()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Browser roles must not execute the review trigger function directly.';
  END IF;

  SELECT count(*)::integer
    INTO v_trigger_count
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.reviews'::regclass
    AND t.tgname = 'trg_validate_review_insert'
    AND NOT t.tgisinternal
    AND t.tgenabled <> 'D'
    AND t.tgfoid = 'public.validate_review_insert()'::regprocedure;

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one enabled review validation trigger, found %.', v_trigger_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.reviews r
    JOIN public.bookings b ON b.id = r.booking_id
    WHERE b.booking_kind IS DISTINCT FROM 'activity'
  ) THEN
    RAISE EXCEPTION 'Unexpected Professional reviews exist while Professional review is disabled.';
  END IF;
END;
$$;

-- Contract test: Customer booking creation must serialize before checking
-- for an existing pending-payment reservation.
DO $test$
DECLARE
  v_definition text;
  v_lock_position integer;
  v_pending_check_position integer;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  )
  INTO v_definition;

  v_lock_position := strpos(v_definition, 'FOR UPDATE');
  v_pending_check_position := strpos(v_definition, 'IF EXISTS');

  IF v_lock_position = 0 OR v_pending_check_position = 0
     OR v_lock_position >= v_pending_check_position
     OR strpos(v_definition, 'Lock the Customer row before checking pending bookings') = 0 THEN
    RAISE EXCEPTION 'create_booking must lock the Customer row before checking pending bookings';
  END IF;

  IF strpos(v_definition, 'pending_payment') = 0
     OR strpos(v_definition, 'payment_expires_at > NOW()') = 0 THEN
    RAISE EXCEPTION 'create_booking pending-payment guard is missing';
  END IF;

  IF pg_catalog.has_function_privilege(
    'anon',
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Anonymous users must not execute create_booking';
  END IF;
END;
$test$;

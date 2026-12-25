-- Read-only contract: generic expiry worker must remain Activity-only.
DO $$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef('public.expire_stale_booking_reservations()'::regprocedure)
    INTO v_def;

  IF position('booking_kind = ''activity''' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Pending-payment expiry must explicitly filter Activity bookings.';
  END IF;

  IF position('b.booking_kind = ''activity''' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Talent confirmation/refund reminders must explicitly filter Activity bookings.';
  END IF;

  IF position('booking_kind = ''professional_service''' IN v_def) > 0 THEN
    RAISE EXCEPTION 'Professional bookings must not be processed by the generic Activity expiry worker.';
  END IF;

  IF has_function_privilege('anon','public.expire_stale_booking_reservations()','EXECUTE')
     OR has_function_privilege('authenticated','public.expire_stale_booking_reservations()','EXECUTE') THEN
    RAISE EXCEPTION 'Expiry worker must not be executable by client roles.';
  END IF;
END;
$$;

-- Owner filters must be in the SELECT predicates before their row locks.
DO $$
DECLARE
  v_request text := pg_get_functiondef(
    'public.request_professional_booking_completion(uuid,text,text[])'::regprocedure
  );
  v_confirm text := pg_get_functiondef(
    'public.confirm_professional_booking_completion(uuid)'::regprocedure
  );
  v_booking_select integer;
  v_booking_owner integer;
  v_booking_lock integer;
  v_existing_select integer;
  v_existing_owner integer;
  v_existing_customer integer;
  v_existing_lock integer;
  v_customer_owner integer;
  v_customer_lock integer;
BEGIN
  v_booking_select := position('FROM public.bookings' IN v_request);
  v_booking_owner := position('professional_provider_user_id_snapshot = v_actor' IN v_request);
  v_booking_lock := position('FOR UPDATE' IN v_request);
  IF v_booking_select = 0 OR v_booking_owner < v_booking_select
     OR v_booking_lock = 0 OR v_booking_owner > v_booking_lock THEN
    RAISE EXCEPTION 'Professional completion submission must scope booking provider before row lock';
  END IF;

  v_existing_select := position('FROM public.professional_completion_requests' IN v_request);
  v_existing_owner := position('provider_user_id = v_actor' IN v_request);
  v_existing_customer := position('customer_user_id = v_booking.customer_id' IN v_request);
  v_existing_lock := position('FOR UPDATE' IN substring(v_request FROM v_existing_select));
  IF v_existing_select = 0 OR v_existing_owner < v_existing_select
     OR v_existing_customer < v_existing_select
     OR v_existing_lock = 0
     OR v_existing_owner > v_existing_select + v_existing_lock
     OR v_existing_customer > v_existing_select + v_existing_lock THEN
    RAISE EXCEPTION 'Existing completion request lookup must scope provider before row lock';
  END IF;

  v_customer_owner := position('customer_user_id = v_actor' IN v_confirm);
  v_customer_lock := position('FOR UPDATE' IN v_confirm);
  IF v_customer_owner = 0 OR v_customer_lock = 0 OR v_customer_owner > v_customer_lock THEN
    RAISE EXCEPTION 'Professional completion confirmation must scope customer before row lock';
  END IF;

  IF position('Permintaan penyelesaian tidak ditemukan.' IN v_confirm) = 0 THEN
    RAISE EXCEPTION 'Professional completion confirmation must keep generic non-owner denial';
  END IF;
END;
$$;

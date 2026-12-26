DO $migration$
DECLARE
  v_expiry_function text;
  v_review_function text;
  v_old_expiry text := $old$
      AND payment_expires_at <= now()
    RETURNING id
$old$;
  v_new_expiry text := $new$
      AND payment_expires_at <= now()
      AND NOT EXISTS (
        SELECT 1
        FROM public.qris_payment_submissions s
        WHERE s.booking_id = bookings.id
          AND s.status = 'pending_review'
      )
    RETURNING id
$new$;
  v_old_review text := $oldreview$
  IF v_booking.payment_expires_at <= NOW() THEN
    RAISE EXCEPTION 'Booking telah kedaluwarsa; pembayaran tidak boleh disahkan otomatis.';
  END IF;
$oldreview$;
  v_new_review text := $newreview$
  -- The submission RPC only records proof while the booking is unexpired.
  -- Finance may finish reviewing that valid submission after the original deadline.
$newreview$;
BEGIN
  SELECT pg_get_functiondef('public.expire_stale_booking_reservations()'::regprocedure)
    INTO v_expiry_function;
  IF position('s.status = ''pending_review''' in v_expiry_function) = 0 THEN
    IF position(v_old_expiry in v_expiry_function) = 0 THEN
      RAISE EXCEPTION 'Expiry guard pattern not found; migration stopped safely.';
    END IF;
    v_expiry_function := replace(v_expiry_function, v_old_expiry, v_new_expiry);
    EXECUTE v_expiry_function;
  END IF;

  SELECT pg_get_functiondef(
    'public.admin_review_qris_payment(uuid,boolean,text,text,text)'::regprocedure
  ) INTO v_review_function;
  IF position('Finance may finish reviewing that valid submission' in v_review_function) = 0 THEN
    IF position(v_old_review in v_review_function) = 0 THEN
      RAISE EXCEPTION 'QRIS review expiry guard pattern not found; migration stopped safely.';
    END IF;
    v_review_function := replace(v_review_function, v_old_review, v_new_review);
    EXECUTE v_review_function;
  END IF;
END;
$migration$;

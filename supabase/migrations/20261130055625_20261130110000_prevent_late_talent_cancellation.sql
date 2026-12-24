-- Talent may cancel only before the reserved session begins.
-- After start_time, the booking must go through the incident/support workflow.
CREATE OR REPLACE FUNCTION public.request_talent_cancellation(
  p_booking_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_refund_id UUID;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NULLIF(trim(COALESCE(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Alasan pembatalan wajib diisi.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.talent_id <> v_actor THEN
    RAISE EXCEPTION 'Booking tidak ditemukan atau Anda bukan Talent pemiliknya.';
  END IF;

  IF v_booking.start_time <= NOW() THEN
    RAISE EXCEPTION 'Waktu sesi sudah dimulai atau terlewat. Jangan batalkan melalui menu biasa; ajukan laporan insiden kepada Admin YUKU.';
  END IF;

  IF v_booking.status NOT IN (
    'paid_held_in_escrow'::public.booking_status_type,
    'confirmed_by_talent'::public.booking_status_type
  ) THEN
    RAISE EXCEPTION 'Booking tidak dapat dibatalkan oleh Talent pada status saat ini.';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE booking_id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_payment.payment_status <> 'settled_held'::public.payment_status_type THEN
    RAISE EXCEPTION 'Pembayaran tidak ditemukan atau tidak lagi berada dalam status escrow. Perlu peninjauan Admin.';
  END IF;

  INSERT INTO public.refunds (
    payment_id, booking_id, customer_id, refund_amount, reason, status
  ) VALUES (
    v_payment.id,
    p_booking_id,
    v_booking.customer_id,
    v_payment.amount,
    trim(p_reason),
    'requested'::public.refund_status_type
  ) RETURNING id INTO v_refund_id;

  UPDATE public.bookings
  SET status = 'cancelled_by_talent'::public.booking_status_type,
      cancellation_reason = trim(p_reason),
      updated_at = NOW()
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'refund_id', v_refund_id,
    'booking_id', p_booking_id,
    'refund_amount', v_payment.amount,
    'status', 'requested'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_talent_cancellation(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_talent_cancellation(UUID, TEXT) TO authenticated;

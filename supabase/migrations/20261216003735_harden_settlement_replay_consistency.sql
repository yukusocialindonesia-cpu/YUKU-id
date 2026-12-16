-- A successful settlement retry must match the original payment receipt.
-- A booking status alone is not proof that an incoming retry is the same payment.
CREATE OR REPLACE FUNCTION public.settle_booking_payment(
  p_booking_id UUID,
  p_provider public.payment_provider_type DEFAULT 'manual_qris',
  p_provider_charge_id TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'qris',
  p_webhook_payload JSONB DEFAULT '{}'::jsonb
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_route TEXT := p_provider::TEXT;
  v_payment_method TEXT := COALESCE(NULLIF(TRIM(p_payment_method), ''), 'qris');
  v_provider_charge_id TEXT := NULLIF(TRIM(COALESCE(p_provider_charge_id, '')), '');
BEGIN
  IF session_user NOT IN ('postgres','supabase_admin')
     AND COALESCE(auth.jwt() ->> 'role','') <> 'service_role' THEN
    RAISE EXCEPTION 'Akses Ditolak: settlement hanya boleh dipanggil dari server.';
  END IF;

  IF p_provider IS NULL OR p_provider NOT IN (
    'manual_qris'::public.payment_provider_type,
    'manual_bank_transfer'::public.payment_provider_type
  ) THEN
    RAISE EXCEPTION 'Provider pembayaran tidak lagi didukung.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;

  IF v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    IF v_booking.status IN (
      'paid_held_in_escrow'::public.booking_status_type,
      'confirmed_by_talent'::public.booking_status_type,
      'in_progress'::public.booking_status_type,
      'completed'::public.booking_status_type
    ) THEN
      SELECT * INTO v_payment
      FROM public.payments
      WHERE booking_id = p_booking_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking sudah dibayar tetapi bukti pembayaran asal tidak ditemukan.';
      END IF;

      IF v_provider_charge_id IS NULL
         OR v_payment.provider IS DISTINCT FROM p_provider
         OR v_payment.provider_charge_id IS DISTINCT FROM v_provider_charge_id
         OR v_payment.payment_method IS DISTINCT FROM v_payment_method
         OR v_payment.amount IS DISTINCT FROM v_booking.gross_amount
         OR v_payment.payment_status NOT IN (
           'settled_held'::public.payment_status_type,
           'released_to_talent'::public.payment_status_type,
           'disputed_hold'::public.payment_status_type,
           'refunded'::public.payment_status_type
         ) THEN
        RAISE EXCEPTION 'Settlement retry tidak cocok dengan bukti pembayaran yang sudah tercatat.';
      END IF;

      RETURN TRUE;
    END IF;

    RAISE EXCEPTION 'Booking sudah berstatus % dan tidak dapat dibayar.', v_booking.status;
  END IF;

  IF v_booking.payment_expires_at <= NOW() THEN
    UPDATE public.bookings
    SET status = 'expired'::public.booking_status_type,
        cancellation_reason = 'Batas waktu pembayaran telah habis',
        updated_at = NOW()
    WHERE id = p_booking_id;
    RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.';
  END IF;

  IF v_provider_charge_id IS NULL THEN
    RAISE EXCEPTION 'Referensi transaksi provider wajib tersedia untuk settlement.';
  END IF;

  IF v_booking.payment_route IS NULL THEN
    UPDATE public.bookings
    SET payment_route = v_route, updated_at = NOW()
    WHERE id = p_booking_id;
  ELSIF v_booking.payment_route <> v_route THEN
    RAISE EXCEPTION 'Pembayaran ditolak: booking terkunci pada metode %.', v_booking.payment_route;
  END IF;

  INSERT INTO public.payments(
    booking_id, provider, provider_charge_id, payment_method,
    amount, payment_status, paid_at, webhook_payload_history
  )
  VALUES (
    v_booking.id, p_provider, v_provider_charge_id,
    v_payment_method, v_booking.gross_amount,
    'settled_held'::public.payment_status_type,
    NOW(), ARRAY[COALESCE(p_webhook_payload, '{}'::jsonb)]
  )
  ON CONFLICT (booking_id) DO UPDATE SET
    provider = EXCLUDED.provider,
    provider_charge_id = EXCLUDED.provider_charge_id,
    payment_method = EXCLUDED.payment_method,
    payment_status = 'settled_held'::public.payment_status_type,
    paid_at = COALESCE(public.payments.paid_at, NOW()),
    webhook_payload_history = array_append(
      public.payments.webhook_payload_history,
      COALESCE(p_webhook_payload, '{}'::jsonb)
    ),
    updated_at = NOW();

  UPDATE public.bookings
  SET status = 'paid_held_in_escrow'::public.booking_status_type,
      updated_at = NOW()
  WHERE id = v_booking.id;

  RETURN TRUE;
END;
$function$;

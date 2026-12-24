-- Restore Production QRIS proof RPC after qris settings/submission tables exist.
-- Definition was inspected read-only from Production pg_get_functiondef().
CREATE OR REPLACE FUNCTION public.submit_qris_payment_proof(
  p_booking_id uuid,
  p_proof_storage_path text,
  p_claimed_amount bigint,
  p_transfer_reference text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_settings public.qris_payment_settings%ROWTYPE;
  v_submission_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF p_claimed_amount IS NULL OR p_claimed_amount <= 0 THEN
    RAISE EXCEPTION 'Nominal pembayaran tidak valid.';
  END IF;
  IF p_proof_storage_path IS NULL
     OR p_proof_storage_path !~ ('^' || p_booking_id::text || '/[A-Za-z0-9._-]+$') THEN
    RAISE EXCEPTION 'Lokasi bukti pembayaran tidak valid.';
  END IF;
  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_booking.customer_id <> auth.uid() THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;
  IF v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    RAISE EXCEPTION 'Booking tidak lagi menunggu pembayaran.';
  END IF;
  IF v_booking.payment_expires_at <= NOW() THEN
    RAISE EXCEPTION 'Batas waktu pembayaran telah kedaluwarsa.';
  END IF;
  IF p_claimed_amount <> v_booking.gross_amount THEN
    RAISE EXCEPTION 'Nominal harus sama persis dengan total booking.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'qris-payment-proofs' AND o.name = p_proof_storage_path
  ) THEN RAISE EXCEPTION 'File bukti pembayaran tidak ditemukan di penyimpanan YUKU.'; END IF;
  PERFORM public.claim_booking_payment_route(p_booking_id, 'manual_qris');
  SELECT * INTO v_settings FROM public.qris_payment_settings WHERE id = TRUE;
  IF NOT FOUND OR v_settings.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Pembayaran QRIS sedang tidak aktif.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.qris_payment_submissions
    WHERE booking_id = p_booking_id AND status = 'pending_review'
  ) THEN
    RAISE EXCEPTION 'Bukti pembayaran untuk booking ini masih menunggu pemeriksaan Admin.';
  END IF;
  INSERT INTO public.qris_payment_submissions(
    booking_id, customer_id, proof_storage_path, claimed_amount, transfer_reference
  ) VALUES (
    p_booking_id, auth.uid(), p_proof_storage_path, p_claimed_amount,
    NULLIF(trim(COALESCE(p_transfer_reference,'')), '')
  ) RETURNING id INTO v_submission_id;
  UPDATE public.bookings
  SET payment_expires_at = GREATEST(payment_expires_at, NOW() + INTERVAL '24 hours'),
      updated_at = NOW()
  WHERE id = p_booking_id;
  RETURN v_submission_id;
END;
$function$;

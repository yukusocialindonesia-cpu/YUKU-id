-- Allow an optional admin note when approving a QRIS proof.
-- Rejections still require a reason. Payment verification and settlement guards
-- are intentionally unchanged.
CREATE OR REPLACE FUNCTION public.admin_review_qris_payment(
  p_submission_id uuid,
  p_approve boolean,
  p_admin_notes text,
  p_transfer_reference text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_submission public.qris_payment_submissions%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_payment public.payments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: Admin saja.';
  END IF;

  IF NOT p_approve AND NULLIF(trim(COALESCE(p_admin_notes,'')), '') IS NULL THEN
    RAISE EXCEPTION 'Alasan penolakan wajib diisi.';
  END IF;

  SELECT * INTO v_submission
  FROM public.qris_payment_submissions
  WHERE id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND OR v_submission.status <> 'pending_review' THEN
    RAISE EXCEPTION 'Pengajuan tidak ditemukan atau sudah diproses.';
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = v_submission.booking_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_booking.customer_id <> v_submission.customer_id
     OR v_booking.status <> 'pending_payment'::public.booking_status_type THEN
    RAISE EXCEPTION 'Booking tidak valid, bukan milik Customer pengaju, atau sudah tidak menunggu pembayaran.';
  END IF;

  IF v_booking.payment_expires_at <= NOW() THEN
    RAISE EXCEPTION 'Booking telah kedaluwarsa; pembayaran tidak boleh disahkan otomatis.';
  END IF;

  IF v_booking.payment_route IS DISTINCT FROM 'manual_qris' THEN
    RAISE EXCEPTION 'Booking ini tidak terkunci pada jalur QRIS.';
  END IF;

  IF v_submission.claimed_amount <> v_booking.gross_amount THEN
    RAISE EXCEPTION 'Nominal bukti pembayaran tidak sama dengan tagihan booking.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'qris-payment-proofs'
      AND o.name = v_submission.proof_storage_path
  ) THEN
    RAISE EXCEPTION 'File bukti pembayaran tidak ditemukan.';
  END IF;

  IF p_approve THEN
    IF NULLIF(trim(COALESCE(p_transfer_reference,'')), '') IS NULL THEN
      RAISE EXCEPTION 'Referensi transaksi bank/merchant wajib dicatat.';
    END IF;

    SELECT * INTO v_payment
    FROM public.payments
    WHERE booking_id = v_booking.id
    FOR UPDATE;

    IF NOT FOUND THEN
      INSERT INTO public.payments(
        booking_id, provider, provider_charge_id, payment_method,
        amount, payment_status, paid_at
      )
      VALUES(
        v_booking.id, 'manual_qris'::public.payment_provider_type,
        left(trim(p_transfer_reference),100), 'qris',
        v_booking.gross_amount, 'pending'::public.payment_status_type, NULL
      )
      RETURNING * INTO v_payment;
    END IF;

    IF v_payment.payment_status NOT IN (
      'pending'::public.payment_status_type,
      'failed'::public.payment_status_type
    ) THEN
      RAISE EXCEPTION 'Status pembayaran tidak dapat disahkan.';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.provider_charge_id = left(trim(p_transfer_reference),100)
        AND p.id <> v_payment.id
    ) THEN
      RAISE EXCEPTION 'Referensi transaksi sudah pernah digunakan.';
    END IF;

    UPDATE public.payments
    SET provider = 'manual_qris'::public.payment_provider_type,
        provider_charge_id = left(trim(p_transfer_reference),100),
        payment_method = 'qris',
        amount = v_booking.gross_amount,
        payment_status = 'settled_held'::public.payment_status_type,
        paid_at = NOW(),
        updated_at = NOW()
    WHERE id = v_payment.id;

    UPDATE public.bookings
    SET status = 'paid_held_in_escrow'::public.booking_status_type,
        updated_at = NOW()
    WHERE id = v_booking.id;

    UPDATE public.qris_payment_submissions
    SET status = 'approved', admin_user_id = auth.uid(),
        admin_notes = NULLIF(trim(COALESCE(p_admin_notes,'')), ''), reviewed_at = NOW()
    WHERE id = p_submission_id;

    INSERT INTO public.qris_payment_audit_logs(
      actor_user_id, action, booking_id, submission_id, new_values, reason
    )
    VALUES(
      auth.uid(), 'payment_approved', v_booking.id, p_submission_id,
      jsonb_build_object('amount',v_booking.gross_amount,'transfer_reference',trim(p_transfer_reference)),
      NULLIF(trim(COALESCE(p_admin_notes,'')), '')
    );
  ELSE
    UPDATE public.qris_payment_submissions
    SET status = 'rejected', admin_user_id = auth.uid(),
        admin_notes = trim(p_admin_notes), reviewed_at = NOW()
    WHERE id = p_submission_id;

    INSERT INTO public.qris_payment_audit_logs(
      actor_user_id, action, booking_id, submission_id, reason
    )
    VALUES(
      auth.uid(), 'payment_rejected', v_booking.id, p_submission_id,
      trim(p_admin_notes)
    );
  END IF;

  RETURN TRUE;
END;
$function$;

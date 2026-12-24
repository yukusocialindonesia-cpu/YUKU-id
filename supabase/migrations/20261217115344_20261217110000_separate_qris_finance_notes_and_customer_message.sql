-- Separate Finance-only review notes from the customer-facing rejection message.
-- Restrict direct PostgREST reads to non-sensitive submission columns.
ALTER TABLE public.qris_payment_submissions
  ADD COLUMN IF NOT EXISTS customer_message text;

REVOKE SELECT ON TABLE public.qris_payment_submissions FROM PUBLIC, anon, authenticated;
REVOKE SELECT (admin_notes) ON TABLE public.qris_payment_submissions FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, booking_id, customer_id, proof_storage_path, claimed_amount,
  transfer_reference, status, reviewed_at, created_at
) ON TABLE public.qris_payment_submissions TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_qris_submission_notes_finance(
  p_submission_ids uuid[]
)
RETURNS TABLE(submission_id uuid, admin_notes text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Finance diperlukan.';
  END IF;

  RETURN QUERY
  SELECT s.id, s.admin_notes
  FROM public.qris_payment_submissions s
  WHERE s.id = ANY(COALESCE(p_submission_ids, ARRAY[]::uuid[]));
END;
$$;
REVOKE ALL ON FUNCTION public.admin_list_qris_submission_notes_finance(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_qris_submission_notes_finance(uuid[]) TO authenticated;

-- Replace the old four-argument RPCs so the customer-facing message can never
-- be conflated with the internal Finance note.
DROP FUNCTION IF EXISTS public.admin_review_qris_payment_finance(uuid, boolean, text, text);
DROP FUNCTION IF EXISTS public.admin_review_qris_payment_finance(uuid, boolean, text, text, text);
DROP FUNCTION IF EXISTS public.admin_review_qris_payment(uuid, boolean, text, text);

CREATE OR REPLACE FUNCTION public.admin_review_qris_payment(
  p_submission_id uuid,
  p_approve boolean,
  p_admin_notes text,
  p_transfer_reference text,
  p_customer_message text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_submission public.qris_payment_submissions%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_payment public.payments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Finance diperlukan.';
  END IF;

  -- Internal Finance notes are optional, matching the existing approval workflow.
  -- A customer-facing reason remains mandatory for rejection.
  IF NOT p_approve AND NULLIF(trim(COALESCE(p_customer_message, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Alasan yang ditampilkan kepada Customer wajib diisi.';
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
    IF NULLIF(trim(COALESCE(p_transfer_reference, '')), '') IS NULL THEN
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
        left(trim(p_transfer_reference), 100), 'qris',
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
      WHERE p.provider_charge_id = left(trim(p_transfer_reference), 100)
        AND p.id <> v_payment.id
    ) THEN
      RAISE EXCEPTION 'Referensi transaksi sudah pernah digunakan.';
    END IF;

    UPDATE public.payments
    SET provider = 'manual_qris'::public.payment_provider_type,
        provider_charge_id = left(trim(p_transfer_reference), 100),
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
        admin_notes = trim(p_admin_notes), customer_message = NULL,
        reviewed_at = NOW()
    WHERE id = p_submission_id;

    INSERT INTO public.qris_payment_audit_logs(
      actor_user_id, action, booking_id, submission_id, new_values, reason
    )
    VALUES(
      auth.uid(), 'payment_approved', v_booking.id, p_submission_id,
      jsonb_build_object('amount', v_booking.gross_amount, 'transfer_reference', trim(p_transfer_reference)),
      trim(p_admin_notes)
    );
  ELSE
    UPDATE public.qris_payment_submissions
    SET status = 'rejected', admin_user_id = auth.uid(),
        admin_notes = trim(p_admin_notes),
        customer_message = trim(p_customer_message),
        reviewed_at = NOW()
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
$$;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(uuid, boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_qris_payment(uuid, boolean, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_qris_payment_finance(
  p_submission_id uuid,
  p_approve boolean,
  p_admin_notes text,
  p_transfer_reference text,
  p_customer_message text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Finance diperlukan.';
  END IF;
  RETURN public.admin_review_qris_payment(
    p_submission_id, p_approve, p_admin_notes, p_transfer_reference, p_customer_message
  );
END;
$$;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment_finance(uuid, boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_qris_payment_finance(uuid, boolean, text, text, text) TO authenticated;

-- Keep the legacy entry points private; Finance wrappers are the only browser-callable routes.
REVOKE ALL ON FUNCTION public.admin_update_qris_settings(boolean,text,text,text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_review_qris_payment(uuid,boolean,text,text,text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_qris_proof_rejected()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.status = 'rejected'
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id,
      'Bukti Pembayaran QRIS Ditolak',
      COALESCE(
        NULLIF(trim(NEW.customer_message), ''),
        'Bukti pembayaran untuk booking Anda ditolak oleh Admin. Silakan periksa kembali bukti pembayaran.'
      ),
      'payment_status'::public.notification_type,
      jsonb_build_object(
        'booking_id', NEW.booking_id,
        'submission_id', NEW.id,
        'route', '/riwayat-booking'
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF has_table_privilege('authenticated', 'public.qris_payment_submissions', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated masih memiliki table-level SELECT pada QRIS submissions.';
  END IF;
  IF has_column_privilege('authenticated', 'public.qris_payment_submissions', 'admin_notes', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated masih dapat membaca admin_notes.';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.qris_payment_submissions', 'status', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated kehilangan akses status QRIS yang diperlukan Customer.';
  END IF;
END;
$$;

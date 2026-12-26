CREATE OR REPLACE FUNCTION public.notify_customer_booking_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  PERFORM public.create_in_app_notification(
    NEW.customer_id,
    'Booking Berhasil Dibuat',
    'Booking ' || COALESCE(NEW.booking_code, NEW.id::text) ||
      ' berhasil dibuat dan menunggu pembayaran. Selesaikan pembayaran sebelum batas waktu agar reservasi tetap aktif.',
    'booking_update'::public.notification_type,
    jsonb_build_object(
      'booking_id', NEW.id,
      'booking_code', NEW.booking_code,
      'status', NEW.status,
      'route', '/riwayat-booking'
    )
  );
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_customer_booking_created ON public.bookings;
CREATE TRIGGER trg_notify_customer_booking_created
AFTER INSERT ON public.bookings
FOR EACH ROW
WHEN (NEW.status = 'pending_payment'::public.booking_status_type)
EXECUTE FUNCTION public.notify_customer_booking_created();

CREATE OR REPLACE FUNCTION public.notify_customer_qris_proof_submitted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_booking_code text;
BEGIN
  IF NEW.status = 'pending_review' THEN
    SELECT b.booking_code INTO v_booking_code
    FROM public.bookings b
    WHERE b.id = NEW.booking_id;

    PERFORM public.create_in_app_notification(
      NEW.customer_id,
      'Bukti Pembayaran QRIS Diterima',
      'Bukti pembayaran sebesar Rp ' ||
        replace(to_char(NEW.claimed_amount, 'FM999,999,999,999'), ',', '.') ||
        ' untuk booking ' || COALESCE(v_booking_code, '-') ||
        ' berhasil dikirim dan sedang menunggu pemeriksaan Finance YUKU. Anda akan mendapat kabar setelah diperiksa.',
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
$function$;

DROP TRIGGER IF EXISTS trg_notify_customer_qris_proof_submitted ON public.qris_payment_submissions;
CREATE TRIGGER trg_notify_customer_qris_proof_submitted
AFTER INSERT ON public.qris_payment_submissions
FOR EACH ROW
EXECUTE FUNCTION public.notify_customer_qris_proof_submitted();

CREATE OR REPLACE FUNCTION public.notify_customer_cancellation_case()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_booking_code text;
  v_message text;
BEGIN
  SELECT b.booking_code INTO v_booking_code
  FROM public.bookings b
  WHERE b.id = NEW.booking_id;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'pending_admin_review' THEN
      v_message :=
        'Permintaan pembatalan booking ' || COALESCE(v_booking_code, '-') ||
        ' tercatat. Dana sebesar Rp ' ||
        replace(to_char(NEW.retained_pending_admin_amount, 'FM999,999,999,999'), ',', '.') ||
        ' sedang ditahan dan menunggu keputusan Tim Finance YUKU.';
      PERFORM public.notify_all_admins(
        'Kasus Pembatalan Menunggu Keputusan',
        'Booking ' || COALESCE(v_booking_code, '-') ||
          ' memiliki dana tertahan Rp ' ||
          replace(to_char(NEW.retained_pending_admin_amount, 'FM999,999,999,999'), ',', '.') ||
          ' dan memerlukan pemeriksaan Finance.',
        'payment_status'::public.notification_type,
        jsonb_build_object(
          'booking_id', NEW.booking_id,
          'case_id', NEW.id,
          'route', '/admin'
        )
      );
    ELSIF NEW.automatic_refund_amount > 0 THEN
      v_message :=
        'Permintaan pembatalan booking ' || COALESCE(v_booking_code, '-') ||
        ' tercatat. Pengembalian dana sebesar Rp ' ||
        replace(to_char(NEW.automatic_refund_amount, 'FM999,999,999,999'), ',', '.') ||
        ' telah diajukan dan menunggu proses Finance YUKU.';
    ELSE
      v_message :=
        'Booking ' || COALESCE(v_booking_code, '-') ||
        ' berhasil dibatalkan. Karena pembayaran belum dilakukan, tidak ada dana yang perlu dikembalikan.';
    END IF;

    PERFORM public.create_in_app_notification(
      NEW.customer_id,
      'Permintaan Pembatalan Tercatat',
      v_message,
      'booking_update'::public.notification_type,
      jsonb_build_object(
        'booking_id', NEW.booking_id,
        'case_id', NEW.id,
        'route', '/riwayat-booking'
      )
    );

  ELSIF OLD.admin_decision IS DISTINCT FROM NEW.admin_decision
        AND NEW.admin_decision IS NOT NULL
        AND NEW.admin_decision <> 'refund_customer' THEN
    IF NEW.admin_decision = 'extend_hold' THEN
      v_message :=
        'Tim Finance memperpanjang penahanan dana untuk booking ' ||
        COALESCE(v_booking_code, '-') ||
        CASE WHEN NEW.admin_hold_until IS NOT NULL
          THEN ' sampai ' || to_char(NEW.admin_hold_until AT TIME ZONE 'Asia/Jakarta', 'DD Mon YYYY HH24:MI') || ' WIB.'
          ELSE '.'
        END;
    ELSIF NEW.admin_decision = 'compensate_talent' THEN
      v_message :=
        'Tim YUKU telah menyelesaikan pemeriksaan pembatalan booking ' ||
        COALESCE(v_booking_code, '-') ||
        '. Berdasarkan hasil pemeriksaan, dana tertahan diberikan kepada Talent. Rincian tersedia di Riwayat Booking.';
    ELSE
      v_message :=
        'Keputusan Admin atas pembatalan booking ' ||
        COALESCE(v_booking_code, '-') ||
        ' telah diperbarui. Silakan periksa Riwayat Booking.';
    END IF;

    PERFORM public.create_in_app_notification(
      NEW.customer_id,
      'Pembaruan Keputusan Pembatalan',
      v_message,
      'payment_status'::public.notification_type,
      jsonb_build_object(
        'booking_id', NEW.booking_id,
        'case_id', NEW.id,
        'route', '/riwayat-booking'
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_customer_cancellation_case ON public.customer_cancellation_cases;
CREATE TRIGGER trg_notify_customer_cancellation_case
AFTER INSERT OR UPDATE OF status, admin_decision
ON public.customer_cancellation_cases
FOR EACH ROW
EXECUTE FUNCTION public.notify_customer_cancellation_case();

REVOKE ALL ON FUNCTION public.notify_customer_booking_created() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_customer_qris_proof_submitted() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_customer_cancellation_case() FROM PUBLIC, anon, authenticated;

-- Notify Customers when a bank-transfer proof is rejected by Finance.
-- Mirrors the existing QRIS rejection notification flow.
CREATE OR REPLACE FUNCTION public.notify_bank_transfer_proof_rejected()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.status = 'rejected'
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id,
      'Bukti Transfer Bank Ditolak',
      COALESCE(
        'Bukti transfer bank untuk booking ' || b.booking_code || ' ditolak oleh Admin. ' || NULLIF(trim(NEW.admin_notes), ''),
        'Bukti transfer bank untuk booking ' || b.booking_code || ' ditolak oleh Admin. Silakan periksa kembali pembayaran Anda.'
      ),
      'payment_status'::public.notification_type,
      jsonb_build_object(
        'booking_id', NEW.booking_id,
        'submission_id', NEW.id,
        'route', '/riwayat-booking'
      )
    )
    FROM public.bookings b
    WHERE b.id = NEW.booking_id;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_bank_transfer_proof_rejected ON public.bank_transfer_submissions;

CREATE TRIGGER trg_notify_bank_transfer_proof_rejected
AFTER UPDATE OF status ON public.bank_transfer_submissions
FOR EACH ROW
EXECUTE FUNCTION public.notify_bank_transfer_proof_rejected();

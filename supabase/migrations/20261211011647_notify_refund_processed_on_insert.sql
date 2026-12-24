-- Notify Customers when a refund is inserted already marked as processed.
-- This occurs when Finance resolves a retained cancellation amount directly.
-- Keep UPDATE transition handling for the standard refund-processing flow.
CREATE OR REPLACE FUNCTION public.notify_refund_processed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'processed'::public.refund_status_type
     AND (
       TG_OP = 'INSERT'
       OR (
         TG_OP = 'UPDATE'
         AND OLD.status IS DISTINCT FROM NEW.status
       )
     ) THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id,
      'Refund Berhasil Diproses',
      'Refund sebesar Rp ' || TO_CHAR(NEW.refund_amount, 'FM999,999,999') ||
      ' untuk booking ' || COALESCE(b.booking_code, NEW.booking_id::text) ||
      ' telah diproses oleh YUKU.',
      'payment_status'::public.notification_type,
      jsonb_build_object(
        'booking_id', NEW.booking_id,
        'refund_id', NEW.id,
        'route', '/riwayat-booking'
      )
    )
    FROM public.bookings b
    WHERE b.id = NEW.booking_id;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notify_refund_processed ON public.refunds;

CREATE TRIGGER trg_notify_refund_processed
AFTER INSERT OR UPDATE OF status ON public.refunds
FOR EACH ROW
EXECUTE FUNCTION public.notify_refund_processed();

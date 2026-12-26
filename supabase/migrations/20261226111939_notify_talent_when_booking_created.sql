-- Keep the Production migration history represented in source control.
-- Notify the assigned Talent when a Customer creates a booking; payment success
-- remains a separate notification event.
CREATE OR REPLACE FUNCTION public.notify_admin_on_new_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.notify_all_admins(
    'Booking Baru YUKU',
    'Ada booking baru dengan kode ' || COALESCE(NEW.booking_code, NEW.id::text) || '. Silakan periksa dashboard Admin.',
    'booking_update'::public.notification_type,
    jsonb_build_object(
      'booking_id', NEW.id,
      'booking_code', NEW.booking_code,
      'route', '/admin'
    )
  );

  IF NEW.status = 'pending_payment' AND NEW.talent_id IS NOT NULL THEN
    PERFORM public.create_in_app_notification(
      NEW.talent_id,
      'Booking Baru — Menunggu Pembayaran',
      'Ada Customer membuat booking ' || COALESCE(NEW.booking_code, NEW.id::text) || '. Booking menunggu pembayaran Customer. Anda akan mendapat notifikasi lagi setelah pembayaran berhasil.',
      'booking_update'::public.notification_type,
      jsonb_build_object(
        'booking_id', NEW.id,
        'booking_code', NEW.booking_code,
        'status', NEW.status,
        'route', '/dashboard-talent'
      )
    );
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notify_admin_on_new_booking() FROM PUBLIC, anon, authenticated;

-- Notify the assigned Talent as soon as a Customer creates a booking.
-- Keep the existing scoped Admin notification and add a separate Talent notification.
-- The later paid_held_in_escrow notification remains the payment-success event.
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

-- The existing AFTER INSERT trigger remains attached to this function.

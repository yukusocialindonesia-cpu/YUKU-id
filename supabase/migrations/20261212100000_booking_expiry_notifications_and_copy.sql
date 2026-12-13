-- Notify the customer when the 15-minute unpaid booking reservation expires.
-- Also correct the Talent completion copy to reflect the immediate escrow schedule
-- and the existing report hold, without changing escrow or payment behavior.
--
-- Patch the deployed function definition rather than replacing unrelated notification
-- branches. The function already has a same-status UPDATE guard, so repeated cron
-- invocations cannot duplicate the expiry notification.

DO $migration$
DECLARE
  v_definition text;
  v_old_copy constant text := $old_copy$Kompensasi 80% akan tersedia setelah masa tunggu 24 jam.$old_copy$;
  v_new_copy constant text := $new_copy$Dana 80% akan tersedia di saldo Talent setelah pelepasan escrow selesai, selama tidak ada laporan aktif.$new_copy$;
  v_old_anchor constant text := $old_anchor$  ELSIF NEW.status = 'disputed_hold' THEN$old_anchor$;
  v_new_anchor constant text := $new_anchor$  ELSIF NEW.status = 'expired' THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id,
      'Booking Kedaluwarsa',
      'Reservasi booking ' || NEW.booking_code || ' ditutup otomatis karena batas waktu pembayaran 15 menit telah berakhir. Jika Anda sudah mengirim bukti pembayaran atau saldo terpotong, jangan lakukan pembayaran ulang; hubungi Admin YUKU untuk pemeriksaan.',
      'payment_status'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
  ELSIF NEW.status = 'disputed_hold' THEN$new_anchor$;
BEGIN
  SELECT pg_get_functiondef('public.notify_on_booking_status_change()'::regprocedure)
    INTO v_definition;

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'public.notify_on_booking_status_change() is missing';
  END IF;

  IF position(v_old_copy IN v_definition) > 0 THEN
    v_definition := replace(v_definition, v_old_copy, v_new_copy);
  END IF;

  IF position('ELSIF NEW.status = ''expired'' THEN' IN v_definition) = 0 THEN
    IF position(v_old_anchor IN v_definition) = 0 THEN
      RAISE EXCEPTION 'Could not find the expected booking notification insertion point';
    END IF;
    v_definition := replace(v_definition, v_old_anchor, v_new_anchor);
  END IF;

  IF position('ELSIF NEW.status = ''expired'' THEN' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expired booking notification was not added';
  END IF;

  IF position(v_old_copy IN v_definition) > 0 THEN
    RAISE EXCEPTION 'Stale 24-hour completion notification copy remains';
  END IF;

  EXECUTE v_definition;
END;
$migration$;

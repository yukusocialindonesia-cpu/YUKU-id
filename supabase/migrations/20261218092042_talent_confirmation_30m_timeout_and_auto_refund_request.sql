
-- Idempotent audit trail for paid bookings awaiting Talent confirmation.
CREATE TABLE IF NOT EXISTS public.booking_confirmation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('reminder_10m','reminder_20m','expired_refund_requested')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, event_type)
);
CREATE INDEX IF NOT EXISTS idx_booking_confirmation_events_created
  ON public.booking_confirmation_events(created_at DESC);
ALTER TABLE public.booking_confirmation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_confirmation_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_confirmation_events FROM anon, authenticated, public;
GRANT ALL ON public.booking_confirmation_events TO service_role;

-- Cron runs as postgres every five minutes. It keeps the existing 15-minute
-- unpaid reservation expiry and adds reminders + refund requests for paid bookings.
CREATE OR REPLACE FUNCTION public.expire_stale_booking_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_updated_count integer := 0;
  v_row record;
  v_event_id uuid;
  v_refund_id uuid;
BEGIN
  WITH expired_rows AS (
    UPDATE public.bookings
    SET status = 'expired'::public.booking_status_type,
        cancellation_reason = 'Batas waktu pembayaran 15 menit telah habis',
        updated_at = now()
    WHERE status = 'pending_payment'::public.booking_status_type
      AND payment_expires_at <= now()
    RETURNING id
  )
  SELECT count(*) INTO v_updated_count FROM expired_rows;

  FOR v_row IN
    SELECT b.id AS booking_id, b.booking_code, b.customer_id, b.talent_id,
           b.gross_amount, p.id AS payment_id, p.amount AS payment_amount,
           p.paid_at
    FROM public.bookings b
    JOIN public.payments p ON p.booking_id = b.id
    WHERE b.status = 'paid_held_in_escrow'::public.booking_status_type
      AND p.payment_status = 'settled_held'::public.payment_status_type
      AND p.paid_at IS NOT NULL
      AND p.paid_at <= now() - interval '10 minutes'
    ORDER BY p.paid_at
    FOR UPDATE OF b, p SKIP LOCKED
  LOOP
    -- Expire first at 30 minutes; do not send late reminders.
    IF v_row.paid_at <= now() - interval '30 minutes' THEN
      IF v_row.payment_amount <> v_row.gross_amount THEN
        -- Leave the booking in escrow for Finance review; never request
        -- a refund for a ledger amount that does not match the booking.
        CONTINUE;
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM public.refunds r
        WHERE r.payment_id = v_row.payment_id
          AND r.status IN (
            'requested'::public.refund_status_type,
            'approved'::public.refund_status_type,
            'processed'::public.refund_status_type
          )
      ) THEN
        INSERT INTO public.refunds (
          payment_id, booking_id, customer_id, refund_amount, reason, status
        ) VALUES (
          v_row.payment_id, v_row.booking_id, v_row.customer_id,
          v_row.payment_amount,
          'Otomatis: Talent tidak mengonfirmasi booking dalam 30 menit setelah pembayaran.',
          'requested'::public.refund_status_type
        )
        RETURNING id INTO v_refund_id;
      END IF;

      INSERT INTO public.booking_confirmation_events (booking_id, event_type)
      VALUES (v_row.booking_id, 'expired_refund_requested')
      ON CONFLICT (booking_id, event_type) DO NOTHING
      RETURNING id INTO v_event_id;

      UPDATE public.bookings
      SET status = 'expired'::public.booking_status_type,
          cancellation_reason = 'Talent tidak mengonfirmasi dalam 30 menit setelah pembayaran; permintaan refund penuh dibuat untuk diproses Finance.',
          updated_at = now()
      WHERE id = v_row.booking_id
        AND status = 'paid_held_in_escrow'::public.booking_status_type;

      IF FOUND THEN
        v_updated_count := v_updated_count + 1;
      END IF;
    ELSE
      IF v_row.paid_at <= now() - interval '10 minutes' THEN
        INSERT INTO public.booking_confirmation_events (booking_id, event_type)
        VALUES (v_row.booking_id, 'reminder_10m')
        ON CONFLICT (booking_id, event_type) DO NOTHING
        RETURNING id INTO v_event_id;

        IF v_event_id IS NOT NULL THEN
          PERFORM public.create_in_app_notification(
            v_row.talent_id,
            'Pengingat Konfirmasi Booking',
            'Booking ' || v_row.booking_code || ' belum Anda konfirmasi. Mohon terima atau tolak pesanan sebelum batas 30 menit.',
            'booking_update'::public.notification_type,
            jsonb_build_object('booking_id', v_row.booking_id, 'booking_code', v_row.booking_code, 'route', '/dashboard-talent')
          );
        END IF;
      END IF;

      IF v_row.paid_at <= now() - interval '20 minutes' THEN
        INSERT INTO public.booking_confirmation_events (booking_id, event_type)
        VALUES (v_row.booking_id, 'reminder_20m')
        ON CONFLICT (booking_id, event_type) DO NOTHING
        RETURNING id INTO v_event_id;

        IF v_event_id IS NOT NULL THEN
          PERFORM public.create_in_app_notification(
            v_row.talent_id,
            'Pengingat Terakhir Konfirmasi Booking',
            'Booking ' || v_row.booking_code || ' akan kedaluwarsa dalam 10 menit jika belum Anda konfirmasi.',
            'booking_update'::public.notification_type,
            jsonb_build_object('booking_id', v_row.booking_id, 'booking_code', v_row.booking_code, 'route', '/dashboard-talent')
          );
        END IF;
      END IF;
    END IF;
    v_event_id := NULL;
  END LOOP;

  RETURN v_updated_count;
END;
$function$;

-- Notify both booking participants when a paid booking expires awaiting Talent.
CREATE OR REPLACE FUNCTION public.notify_on_booking_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'paid_held_in_escrow' THEN
    PERFORM public.create_in_app_notification(
      NEW.talent_id, 'Pesanan Baru Siap Dikonfirmasi',
      'Booking ' || NEW.booking_code || ' telah dibayar Customer. Segera konfirmasi jadwal di Dashboard Talent.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/dashboard-talent')
    );
    PERFORM public.create_in_app_notification(
      NEW.customer_id, 'Pembayaran Diterima (Escrow)',
      'Pembayaran untuk booking ' || NEW.booking_code || ' telah diamankan di escrow YUKU.',
      'payment_status'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
  ELSIF NEW.status = 'confirmed_by_talent' THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id, 'Booking Dikonfirmasi Talent',
      'Talent telah mengonfirmasi jadwal untuk booking ' || NEW.booking_code || '.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
  ELSIF NEW.status = 'in_progress' THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id, 'Sesi Aktivitas Dimulai',
      'Sesi untuk booking ' || NEW.booking_code || ' sedang berlangsung.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
  ELSIF NEW.status = 'completed' THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id, 'Sesi Selesai — Beri Ulasan',
      'Sesi booking ' || NEW.booking_code || ' telah selesai. Anda dapat memberikan rating dan ulasan di Riwayat Booking.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
    PERFORM public.create_in_app_notification(
      NEW.talent_id, 'Sesi Selesai & Dana Masuk Proses Escrow',
      'Sesi booking ' || NEW.booking_code || ' selesai. Dana 80% akan tersedia di saldo Talent setelah pelepasan escrow selesai, selama tidak ada laporan aktif.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/dashboard-talent')
    );
  ELSIF NEW.status = 'expired' AND OLD.status = 'pending_payment' THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id, 'Booking Kedaluwarsa',
      'Reservasi booking ' || NEW.booking_code || ' ditutup otomatis karena batas waktu pembayaran 15 menit telah berakhir. Jika Anda sudah mengirim bukti pembayaran atau saldo terpotong, jangan lakukan pembayaran ulang; hubungi Admin YUKU untuk pemeriksaan.',
      'payment_status'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
  ELSIF NEW.status = 'expired' AND OLD.status = 'paid_held_in_escrow' THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id, 'Booking Kedaluwarsa — Refund Diajukan',
      'Talent belum mengonfirmasi booking ' || NEW.booking_code || ' dalam 30 menit. Permintaan pengembalian dana penuh sudah dibuat dan menunggu diproses Finance YUKU.',
      'payment_status'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
    PERFORM public.create_in_app_notification(
      NEW.talent_id, 'Batas Konfirmasi Booking Terlewati',
      'Booking ' || NEW.booking_code || ' kedaluwarsa karena tidak dikonfirmasi dalam 30 menit. Permintaan refund penuh telah masuk ke Finance.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/dashboard-talent')
    );
  ELSIF NEW.status = 'cancelled_by_talent' THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id, 'Booking Dibatalkan Talent',
      'Booking ' || NEW.booking_code || ' dibatalkan oleh Talent.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
  ELSIF NEW.status = 'cancelled_by_customer' AND OLD.status <> 'pending_payment' THEN
    PERFORM public.create_in_app_notification(
      NEW.talent_id, 'Booking Dibatalkan Customer',
      'Booking ' || NEW.booking_code || ' dibatalkan oleh Customer.',
      'booking_update'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/dashboard-talent')
    );
  ELSIF NEW.status = 'disputed_hold' THEN
    PERFORM public.create_in_app_notification(
      NEW.customer_id, 'Booking Ditahan untuk Peninjauan',
      'Status booking ' || NEW.booking_code || ' ditahan sementara oleh Tim Keamanan YUKU.',
      'system_alert'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/riwayat-booking')
    );
    PERFORM public.create_in_app_notification(
      NEW.talent_id, 'Booking Ditahan untuk Peninjauan',
      'Status booking ' || NEW.booking_code || ' ditahan sementara oleh Tim Keamanan YUKU.',
      'system_alert'::public.notification_type,
      jsonb_build_object('booking_id', NEW.id, 'booking_code', NEW.booking_code, 'route', '/dashboard-talent')
    );
  END IF;

  RETURN NEW;
END;
$function$;

-- Allow Finance to complete the real refund transition after an expired paid booking.
CREATE OR REPLACE FUNCTION public.guard_booking_status_actor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    IF NEW.status_before_dispute IS DISTINCT FROM OLD.status_before_dispute
       AND pg_trigger_depth() <= 1
       AND session_user NOT IN ('postgres', 'supabase_admin')
       AND COALESCE(auth.jwt() ->> 'role', '') <> 'service_role' THEN
      RAISE EXCEPTION 'Akses Ditolak: snapshot status sengketa hanya dapat diubah melalui alur moderasi laporan.';
    END IF;
    RETURN NEW;
  END IF;

  IF public.has_admin_permission('support')
     AND NEW.status = 'disputed_hold'::public.booking_status_type
     AND OLD.status IN (
       'paid_held_in_escrow'::public.booking_status_type,
       'confirmed_by_talent'::public.booking_status_type,
       'in_progress'::public.booking_status_type,
       'completed'::public.booking_status_type
     )
     AND NEW.status_before_dispute = COALESCE(OLD.status_before_dispute, OLD.status)
     AND EXISTS (
       SELECT 1 FROM public.reports_complaints rc
       WHERE rc.booking_id = OLD.id
         AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
     ) THEN
    RETURN NEW;
  END IF;

  IF public.has_admin_permission('support')
     AND OLD.status = 'disputed_hold'::public.booking_status_type
     AND OLD.status_before_dispute IS NOT NULL
     AND NEW.status = OLD.status_before_dispute
     AND NEW.status_before_dispute IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.reports_complaints rc
       WHERE rc.booking_id = OLD.id
         AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
     ) THEN
    RETURN NEW;
  END IF;

  IF public.has_admin_permission('finance')
     AND NEW.status = 'paid_held_in_escrow'::public.booking_status_type
     AND OLD.status = 'pending_payment'::public.booking_status_type
     AND EXISTS (
       SELECT 1 FROM public.payments p
       WHERE p.booking_id = OLD.id
         AND p.payment_status = 'settled_held'::public.payment_status_type
         AND p.provider::text = OLD.payment_route
         AND p.amount = OLD.gross_amount
         AND NULLIF(trim(COALESCE(p.provider_charge_id, '')), '') IS NOT NULL
     ) THEN
    RETURN NEW;
  END IF;

  IF public.has_admin_permission('finance')
     AND NEW.status = 'refunded'::public.booking_status_type
     AND OLD.status IN (
       'paid_held_in_escrow'::public.booking_status_type,
       'confirmed_by_talent'::public.booking_status_type,
       'in_progress'::public.booking_status_type,
       'completed'::public.booking_status_type,
       'disputed_hold'::public.booking_status_type,
       'expired'::public.booking_status_type
     )
     AND EXISTS (
       SELECT 1 FROM public.payments p
       WHERE p.booking_id = OLD.id
         AND p.payment_status = 'refunded'::public.payment_status_type
         AND p.amount = OLD.gross_amount
         AND (
           SELECT COALESCE(SUM(r.refund_amount), 0)
           FROM public.refunds r
           WHERE r.payment_id = p.id
             AND r.status = 'processed'::public.refund_status_type
         ) >= p.amount
     ) THEN
    RETURN NEW;
  END IF;

  IF session_user IN ('postgres', 'supabase_admin')
     OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
     OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancelled_by_customer'::public.booking_status_type THEN
    IF v_actor IS NULL OR v_actor <> OLD.customer_id THEN
      RAISE EXCEPTION 'Hanya Customer pemesan yang dapat membatalkan booking sebagai cancelled_by_customer.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.customer_cancellation_cases c
      WHERE c.booking_id = OLD.id
        AND c.customer_id = OLD.customer_id
        AND c.policy_code IN ('unpaid_cancel', 'more_than_24h', '6_to_24h', 'under_6h')
    ) THEN
      RAISE EXCEPTION 'Pembatalan Customer wajib melalui proses permintaan pembatalan resmi.';
    END IF;
  ELSIF NEW.status = 'cancelled_by_talent'::public.booking_status_type THEN
    IF v_actor IS NULL OR v_actor <> OLD.talent_id THEN
      RAISE EXCEPTION 'Hanya Talent pemilik booking yang dapat membatalkan booking sebagai cancelled_by_talent.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.refunds rf
      WHERE rf.booking_id = OLD.id
        AND rf.customer_id = OLD.customer_id
        AND rf.refund_amount >= OLD.gross_amount
        AND rf.status = 'requested'::public.refund_status_type
    ) THEN
      RAISE EXCEPTION 'Pembatalan Talent harus membuat permintaan refund penuh terlebih dahulu.';
    END IF;
  ELSIF NEW.status IN (
    'confirmed_by_talent'::public.booking_status_type,
    'in_progress'::public.booking_status_type
  ) THEN
    IF v_actor IS NULL OR v_actor <> OLD.talent_id THEN
      RAISE EXCEPTION 'Hanya Talent pemilik booking yang dapat mengubah status sesi ini.';
    END IF;
  ELSIF NEW.status = 'completed'::public.booking_status_type THEN
    IF NEW.customer_completed_at IS NULL OR NEW.talent_completed_at IS NULL THEN
      RAISE EXCEPTION 'Booking hanya dapat selesai setelah Customer dan Talent sama-sama mengonfirmasi sesi.';
    END IF;
  ELSIF NEW.status = 'disputed_hold'::public.booking_status_type THEN
    IF v_actor IS NULL OR v_actor NOT IN (OLD.customer_id, OLD.talent_id) THEN
      RAISE EXCEPTION 'Hanya peserta booking atau Admin Support melalui alur laporan yang dapat menahan booking.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.reports_complaints rc
      WHERE rc.booking_id = OLD.id
        AND rc.status IN ('open'::public.report_status_type, 'investigating'::public.report_status_type)
    ) THEN
      RAISE EXCEPTION 'Booking hanya dapat ditahan jika ada laporan sengketa aktif.';
    END IF;
  ELSIF NEW.status IN (
    'paid_held_in_escrow'::public.booking_status_type,
    'refunded'::public.booking_status_type,
    'expired'::public.booking_status_type
  ) THEN
    RAISE EXCEPTION 'Perubahan status ini hanya boleh dilakukan backend pembayaran atau alur Admin yang berwenang.';
  END IF;

  RETURN NEW;
END;
$function$;

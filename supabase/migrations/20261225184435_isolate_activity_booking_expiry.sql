-- Keep the shared expiry worker strictly on the Activity lifecycle.
-- Professional bookings have their own schedule ledger and must never enter
-- Activity's 30-minute confirmation/refund path.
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
  v_refund_reason text;
BEGIN
  WITH expired_rows AS (
    UPDATE public.bookings
    SET status = 'expired'::public.booking_status_type,
        cancellation_reason = 'Batas waktu pembayaran 15 menit telah habis',
        updated_at = now()
    WHERE booking_kind = 'activity'
      AND status = 'pending_payment'::public.booking_status_type
      AND payment_expires_at <= now()
    RETURNING id
  )
  SELECT count(*) INTO v_updated_count FROM expired_rows;

  FOR v_row IN
    SELECT b.id AS booking_id, b.booking_code, b.customer_id, b.talent_id,
           b.gross_amount, p.id AS payment_id, p.amount AS payment_amount,
           greatest(p.paid_at, policy.activated_at) AS confirmation_started_at
    FROM public.bookings b
    JOIN public.payments p ON p.booking_id = b.id
    CROSS JOIN public.booking_confirmation_policy policy
    WHERE policy.singleton = true
      AND b.booking_kind = 'activity'
      AND b.status = 'paid_held_in_escrow'::public.booking_status_type
      AND p.payment_status = 'settled_held'::public.payment_status_type
      AND p.paid_at IS NOT NULL
      AND greatest(p.paid_at, policy.activated_at) <= now() - interval '10 minutes'
    ORDER BY p.paid_at
    FOR UPDATE OF b, p SKIP LOCKED
  LOOP
    IF v_row.confirmation_started_at <= now() - interval '30 minutes' THEN
      IF v_row.payment_amount IS NULL OR v_row.payment_amount <= 0 THEN
        CONTINUE;
      END IF;

      v_refund_reason := 'Otomatis: Talent tidak mengonfirmasi booking dalam 30 menit setelah pembayaran.';
      IF v_row.payment_amount <> v_row.gross_amount THEN
        v_refund_reason := v_refund_reason || ' PERLU PERHATIAN FINANCE: nominal pembayaran (' ||
          v_row.payment_amount::text || ') berbeda dari nilai booking (' ||
          v_row.gross_amount::text || '). Nilai refund mengikuti dana yang benar-benar diterima.';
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
          v_row.payment_amount, v_refund_reason,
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
          cancellation_reason = CASE
            WHEN v_row.payment_amount <> v_row.gross_amount
              THEN 'Talent tidak mengonfirmasi dalam 30 menit; permintaan refund sebesar dana yang diterima dibuat. Finance diminta memeriksa selisih nominal.'
            ELSE 'Talent tidak mengonfirmasi dalam 30 menit; permintaan refund penuh dibuat untuk diproses Finance.'
          END,
          updated_at = now()
      WHERE id = v_row.booking_id
        AND booking_kind = 'activity'
        AND status = 'paid_held_in_escrow'::public.booking_status_type;

      IF FOUND THEN
        v_updated_count := v_updated_count + 1;
      END IF;
    ELSE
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

      IF v_row.confirmation_started_at <= now() - interval '20 minutes' THEN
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

REVOKE ALL ON FUNCTION public.expire_stale_booking_reservations()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_booking_reservations()
  TO service_role;

COMMENT ON FUNCTION public.expire_stale_booking_reservations() IS
  'Expires and handles confirmation/refund reminders for Activity bookings only. Professional bookings use their own guarded lifecycle and must not be processed by this worker.';

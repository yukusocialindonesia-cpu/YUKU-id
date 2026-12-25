-- Give Professional fixed-price reservations their own expiry worker.
-- This only expires unpaid reservations and releases the private schedule slot.
-- It does not enable booking creation, payments, refunds, or escrow.
BEGIN;

-- Older numeric migration 33 is not replayed by the timestamp-only migration runner.
-- Ensure pg_cron exists before this timestamped migration references cron.job.
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.guard_activity_only_booking_payment_path()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_booking_kind text;
  v_trusted_backend boolean :=
    session_user IN ('postgres', 'supabase_admin')
    OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role';
BEGIN
  IF TG_TABLE_NAME = 'bookings' THEN
    IF TG_OP = 'UPDATE'
       AND NEW.booking_kind IS DISTINCT FROM OLD.booking_kind THEN
      RAISE EXCEPTION 'Jenis booking tidak dapat diubah setelah dibuat.';
    END IF;
    IF NEW.booking_kind IS DISTINCT FROM 'activity' THEN
      IF NEW.payment_route IS NOT NULL THEN
        RAISE EXCEPTION 'Pembayaran Jasa Profesional belum tersedia.';
      END IF;
      IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
        -- A trusted expiry worker may release an unpaid Professional slot.
        IF v_trusted_backend
           AND OLD.booking_kind = 'professional_service'
           AND OLD.status = 'pending_payment'::public.booking_status_type
           AND NEW.status = 'expired'::public.booking_status_type
           AND OLD.payment_expires_at IS NOT NULL
           AND OLD.payment_expires_at <= now() THEN
          RETURN NEW;
        END IF;

        IF NOT (
          NEW.status = 'completed'::public.booking_status_type
          AND OLD.status = 'in_progress'::public.booking_status_type
          AND EXISTS (
            SELECT 1 FROM public.professional_completion_requests r
            WHERE r.booking_id = NEW.id
              AND r.status = 'admin_approved_pending_finance'
          )
        ) THEN
          RAISE EXCEPTION 'Perubahan status Profesional hanya diizinkan melalui alur backend yang disetujui.'
            USING ERRCODE='55000';
        END IF;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  SELECT b.booking_kind INTO v_booking_kind
  FROM public.bookings b WHERE b.id = NEW.booking_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking tidak ditemukan.';
  END IF;
  IF v_booking_kind IS DISTINCT FROM 'activity' THEN
    IF TG_OP = 'UPDATE'
       AND OLD.payment_status = 'settled_held'::public.payment_status_type
       AND NEW.payment_status = 'released_to_talent'::public.payment_status_type
       AND EXISTS (
         SELECT 1 FROM public.professional_completion_requests r
         WHERE r.booking_id = NEW.booking_id
           AND r.status = 'admin_approved_pending_finance'
       ) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Jalur pembayaran Profesional hanya mengizinkan pelepasan escrow setelah persetujuan Finance.'
      USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.expire_stale_professional_booking_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_count integer := 0;
BEGIN
  IF session_user NOT IN ('postgres', 'supabase_admin')
     AND COALESCE(auth.jwt() ->> 'role', '') <> 'service_role' THEN
    RAISE EXCEPTION 'Akses ditolak: kedaluwarsa reservasi Profesional hanya untuk backend tepercaya.'
      USING ERRCODE='42501';
  END IF;

  WITH candidates AS (
    SELECT b.id
    FROM public.bookings b
    WHERE b.booking_kind = 'professional_service'
      AND b.status = 'pending_payment'::public.booking_status_type
      AND b.payment_expires_at IS NOT NULL
      AND b.payment_expires_at <= now()
    ORDER BY b.payment_expires_at, b.id
    FOR UPDATE SKIP LOCKED
  ),
  expired AS (
    UPDATE public.bookings b
    SET status = 'expired'::public.booking_status_type,
        cancellation_reason = 'Batas waktu pembayaran Jasa Profesional telah habis; slot jadwal dilepas otomatis.',
        updated_at = now()
    FROM candidates c
    WHERE b.id = c.id
      AND b.booking_kind = 'professional_service'
      AND b.status = 'pending_payment'::public.booking_status_type
      AND b.payment_expires_at <= now()
    RETURNING b.id
  )
  SELECT count(*)::integer INTO v_count FROM expired;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.expire_stale_professional_booking_reservations()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_professional_booking_reservations()
  TO service_role;

COMMENT ON FUNCTION public.expire_stale_professional_booking_reservations() IS
  'Expires only unpaid Professional booking reservations. The booking schedule sync trigger marks the schedule expired and releases its overlap slot. Never settles, refunds, or releases escrow.';

DO $schedule$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM cron.job
    WHERE jobname = 'professional-stale-booking-reservations'
  ) THEN
    PERFORM cron.schedule(
      'professional-stale-booking-reservations',
      '*/5 * * * *',
      'SELECT public.expire_stale_professional_booking_reservations();'
    );
  END IF;
END;
$schedule$;

COMMIT;

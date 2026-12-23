-- Additive discriminator and fail-closed guard for the future unified booking lifecycle.
-- Existing activity bookings remain the default. This migration does NOT enable
-- professional checkout, payment, completion, escrow, refund, or payout.

BEGIN;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS booking_kind text NOT NULL DEFAULT 'activity',
  ADD COLUMN IF NOT EXISTS professional_talent_service_id uuid,
  ADD COLUMN IF NOT EXISTS professional_service_title_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_pricing_unit_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_quantity_snapshot numeric(12,3),
  ADD COLUMN IF NOT EXISTS professional_unit_rate_snapshot bigint,
  ADD COLUMN IF NOT EXISTS professional_delivery_mode_snapshot text;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_booking_kind_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_booking_kind_check
      CHECK (booking_kind IN ('activity', 'professional_service'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_professional_service_fk'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_service_fk
      FOREIGN KEY (professional_talent_service_id)
      REFERENCES public.professional_talent_services(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_professional_service_snapshot_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_service_snapshot_check
      CHECK (
        booking_kind <> 'professional_service'
        OR (
          professional_talent_service_id IS NOT NULL
          AND NULLIF(btrim(professional_service_title_snapshot), '') IS NOT NULL
          AND NULLIF(btrim(professional_pricing_unit_snapshot), '') IS NOT NULL
          AND professional_quantity_snapshot IS NOT NULL
          AND professional_quantity_snapshot > 0
          AND professional_unit_rate_snapshot IS NOT NULL
          AND professional_unit_rate_snapshot > 0
          AND professional_delivery_mode_snapshot IS NOT NULL
          AND professional_delivery_mode_snapshot IN ('online','offline','hybrid')
        )
      ) NOT VALID;
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS idx_bookings_booking_kind_created_at
  ON public.bookings (booking_kind, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_professional_booking_creation_disabled()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.booking_kind = 'professional_service' THEN
    RAISE EXCEPTION
      'Booking jasa profesional belum tersedia: pembayaran, escrow, penyelesaian, refund, sengketa, dan payout belum lengkap.'
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.booking_kind = 'professional_service' THEN
      RAISE EXCEPTION
        'Jenis booking profesional tidak dapat diubah sebelum lifecycle transaksi lengkap.'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_professional_booking_creation_disabled()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_booking_creation_disabled
  ON public.bookings;

CREATE TRIGGER trg_guard_professional_booking_creation_disabled
BEFORE INSERT OR UPDATE OF booking_kind
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_booking_creation_disabled();

CREATE OR REPLACE FUNCTION public.guard_professional_booking_completion_disabled()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.booking_kind = 'professional_service'
     AND NEW.status = 'completed'::public.booking_status_type THEN
    RAISE EXCEPTION
      'Penyelesaian jasa profesional menunggu permintaan selesai dari provider dan konfirmasi customer.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_professional_booking_completion_disabled()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_booking_completion_disabled
  ON public.bookings;

CREATE TRIGGER trg_guard_professional_booking_completion_disabled
BEFORE INSERT OR UPDATE OF booking_kind, status
ON public.bookings
FOR EACH ROW
WHEN (
  NEW.booking_kind = 'professional_service'
  AND NEW.status = 'completed'::public.booking_status_type
)
EXECUTE FUNCTION public.guard_professional_booking_completion_disabled();

COMMENT ON COLUMN public.bookings.booking_kind IS
  'Unified booking discriminator. Existing and new activity bookings default to activity; professional checkout remains disabled.';
COMMENT ON FUNCTION public.guard_professional_booking_creation_disabled() IS
  'Fail-closed guard: professional booking inserts and kind changes are blocked until all transaction consumers are provider-aware.';
COMMENT ON FUNCTION public.guard_professional_booking_completion_disabled() IS
  'Fail-closed guard: professional completion remains blocked until explicit customer confirmation is implemented.';

COMMIT;

-- YUKU unified booking foundation (additive only).
-- This migration does NOT enable professional-service checkout.
-- Existing activity bookings retain all legacy NOT NULL fields and behavior.
-- Professional checkout stays feature-gated until the complete lifecycle ships.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS booking_kind TEXT NOT NULL DEFAULT 'activity',
  ADD COLUMN IF NOT EXISTS professional_talent_service_id UUID,
  ADD COLUMN IF NOT EXISTS professional_service_title_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS professional_service_description_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS professional_category_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS professional_subcategory_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS professional_pricing_unit_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS professional_quantity_snapshot NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS professional_unit_rate_snapshot BIGINT,
  ADD COLUMN IF NOT EXISTS professional_delivery_mode_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS professional_scope_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS professional_timezone_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS professional_policy_version_snapshot TEXT;

-- Backfill explicitly so the migration remains safe on databases with existing rows.
UPDATE public.bookings
SET booking_kind = 'activity'
WHERE booking_kind IS NULL OR BTRIM(booking_kind) = '';

ALTER TABLE public.bookings
  ALTER COLUMN booking_kind SET DEFAULT 'activity',
  ALTER COLUMN booking_kind SET NOT NULL;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'bookings_booking_kind_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_booking_kind_check
      CHECK (booking_kind IN ('activity', 'professional_service'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'bookings_professional_service_fk'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_service_fk
      FOREIGN KEY (professional_talent_service_id)
      REFERENCES public.professional_talent_services(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'bookings_professional_service_snapshot_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_service_snapshot_check
      CHECK (
        booking_kind <> 'professional_service'
        OR (
          professional_talent_service_id IS NOT NULL
          AND NULLIF(BTRIM(professional_service_title_snapshot), '') IS NOT NULL
          AND NULLIF(BTRIM(professional_pricing_unit_snapshot), '') IS NOT NULL
          AND professional_quantity_snapshot IS NOT NULL
          AND professional_quantity_snapshot > 0
          AND professional_unit_rate_snapshot IS NOT NULL
          AND professional_unit_rate_snapshot > 0
          AND professional_delivery_mode_snapshot IS NOT NULL
          AND professional_delivery_mode_snapshot IN ('online', 'offline', 'hybrid')
        )
      ) NOT VALID;
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS idx_bookings_booking_kind_created_at
  ON public.bookings (booking_kind, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bookings_professional_service_id
  ON public.bookings (professional_talent_service_id)
  WHERE professional_talent_service_id IS NOT NULL;

COMMENT ON COLUMN public.bookings.booking_kind IS
  'Discriminator for the unified booking aggregate. Existing rows default to activity; professional checkout is not enabled by this foundation migration.';

COMMENT ON COLUMN public.bookings.professional_talent_service_id IS
  'Selected professional listing. Nullable during the additive compatibility phase.';

COMMENT ON COLUMN public.bookings.professional_unit_rate_snapshot IS
  'Server-calculated unit rate frozen at professional booking creation; never read from the current listing for historical finance.';

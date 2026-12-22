-- YUKU Professional Services booking — Phase A additive schema foundation.
-- IMPORTANT:
--   * This migration is intentionally non-enabling: it does not make
--     activity_category_id nullable, create a booking RPC, or permit checkout.
--   * Existing activity booking rows retain their legacy shape and behavior.
--   * Do not apply to Production until the complete consumer migration and
--     disposable/staging validation plan has passed.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS booking_kind text NOT NULL DEFAULT 'activity',
  ADD COLUMN IF NOT EXISTS professional_talent_service_id uuid
    REFERENCES public.professional_talent_services(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS professional_provider_id_snapshot uuid
    REFERENCES public.professional_provider_profiles(user_id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS professional_service_title_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_category_id_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_category_title_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_subcategory_id_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_subcategory_title_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_pricing_unit_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_quantity_snapshot numeric(10, 2),
  ADD COLUMN IF NOT EXISTS professional_unit_rate_snapshot bigint,
  ADD COLUMN IF NOT EXISTS professional_currency_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_service_mode_snapshot public.booking_mode_type,
  ADD COLUMN IF NOT EXISTS professional_timezone_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_scope_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS professional_fee_policy_version_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_cancellation_policy_version_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_acceptance_policy_version_snapshot text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_booking_kind_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_booking_kind_check
      CHECK (booking_kind IN ('activity', 'professional_service')) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_professional_pricing_unit_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_pricing_unit_check
      CHECK (
        professional_pricing_unit_snapshot IS NULL
        OR professional_pricing_unit_snapshot IN ('per_hour', 'per_session', 'per_day', 'per_project')
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'bookings_professional_snapshot_positive_check'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_snapshot_positive_check
      CHECK (
        (professional_quantity_snapshot IS NULL OR professional_quantity_snapshot > 0)
        AND (professional_unit_rate_snapshot IS NULL OR professional_unit_rate_snapshot > 0)
      ) NOT VALID;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_bookings_professional_service_id
  ON public.bookings(professional_talent_service_id)
  WHERE professional_talent_service_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_booking_kind_status_created
  ON public.bookings(booking_kind, status, created_at DESC);

COMMENT ON COLUMN public.bookings.booking_kind IS
  'Discriminator for activity vs professional_service. Defaults to activity; professional booking remains disabled until all consumers are migrated.';
COMMENT ON COLUMN public.bookings.professional_talent_service_id IS
  'Reference to the booked professional listing. Null for legacy activity bookings.';
COMMENT ON COLUMN public.bookings.professional_provider_id_snapshot IS
  'Immutable provider participant for a Professional Services booking; populated by the future trusted booking RPC.';
COMMENT ON COLUMN public.bookings.professional_scope_snapshot IS
  'Immutable agreed scope/deliverable details for a professional booking; client writes are not authorized by this foundation migration.';
COMMENT ON COLUMN public.bookings.professional_cancellation_policy_version_snapshot IS
  'Version of the approved professional cancellation/refund policy frozen at booking creation.';

-- NOT VALID checks are intentionally left unvalidated in this foundation phase.
-- Existing rows are all activity by default. A later migration must backfill/
-- validate constraints and only then relax legacy NOT NULL requirements after
-- every booking consumer has been updated and regression-tested.

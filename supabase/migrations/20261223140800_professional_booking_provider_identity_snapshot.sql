-- Production-applied additive provider identity snapshot for unified bookings.
-- This migration is versioned before the full discriminator migration in GitHub.
-- Bootstrap the shared discriminator here so a clean chronological replay can
-- apply the provider constraint first; the later migration adds the remaining
-- professional booking snapshots and fail-closed guards.
-- Professional checkout remains disabled throughout.

BEGIN;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS booking_kind text NOT NULL DEFAULT 'activity',
  ADD COLUMN IF NOT EXISTS professional_provider_user_id_snapshot uuid;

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
      AND conname = 'bookings_professional_provider_snapshot_fk'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_provider_snapshot_fk
      FOREIGN KEY (professional_provider_user_id_snapshot)
      REFERENCES public.users(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_professional_provider_snapshot_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_provider_snapshot_check
      CHECK (
        booking_kind <> 'professional_service'
        OR professional_provider_user_id_snapshot IS NOT NULL
      ) NOT VALID;
  END IF;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.guard_professional_provider_snapshot_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF OLD.booking_kind = 'professional_service'
     AND NEW.professional_provider_user_id_snapshot
         IS DISTINCT FROM OLD.professional_provider_user_id_snapshot THEN
    RAISE EXCEPTION
      'Identitas provider pada booking profesional tidak dapat diubah.'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_professional_provider_snapshot_immutable()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_provider_snapshot_immutable
  ON public.bookings;

CREATE TRIGGER trg_guard_professional_provider_snapshot_immutable
BEFORE UPDATE OF professional_provider_user_id_snapshot
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_provider_snapshot_immutable();

COMMENT ON COLUMN public.bookings.professional_provider_user_id_snapshot IS
  'Immutable provider user ID captured from professional_talent_services.provider_id at trusted booking creation; professional checkout remains disabled until full lifecycle is ready.';

COMMIT;

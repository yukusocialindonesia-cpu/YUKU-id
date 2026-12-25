BEGIN;

-- Professional bookings keep their own schedule model. Activity columns and
-- the existing Activity overlap constraint are intentionally untouched.
ALTER TABLE public.bookings
  ADD COLUMN professional_schedule_start_at timestamptz,
  ADD COLUMN professional_schedule_end_at timestamptz,
  ADD COLUMN professional_schedule_timezone text;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_professional_schedule_snapshot_check
  CHECK (
    booking_kind <> 'professional_service'
    OR (
      (
        professional_pricing_unit_snapshot = 'per_project'
        AND professional_schedule_start_at IS NULL
        AND professional_schedule_end_at IS NULL
        AND professional_schedule_timezone IS NULL
      )
      OR (
        professional_pricing_unit_snapshot IN ('per_hour', 'per_session', 'per_day')
        AND professional_schedule_start_at IS NOT NULL
        AND professional_schedule_end_at IS NOT NULL
        AND professional_schedule_end_at > professional_schedule_start_at
        AND NULLIF(btrim(professional_schedule_timezone), '') IS NOT NULL
      )
    )
  );

CREATE TABLE public.professional_booking_schedules (
  booking_id uuid PRIMARY KEY
    REFERENCES public.bookings(id) ON DELETE CASCADE,
  provider_user_id uuid NOT NULL
    REFERENCES public.users(id) ON DELETE RESTRICT,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  timezone text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_booking_schedules_time_check
    CHECK (end_at > start_at),
  CONSTRAINT professional_booking_schedules_timezone_check
    CHECK (NULLIF(btrim(timezone), '') IS NOT NULL),
  CONSTRAINT professional_booking_schedules_status_check
    CHECK (status IN (
      'pending_payment',
      'paid_held_in_escrow',
      'confirmed_by_talent',
      'in_progress',
      'completed',
      'disputed_hold',
      'cancelled_by_customer',
      'cancelled_by_talent',
      'refunded',
      'expired'
    ))
);

-- One provider cannot be committed to overlapping Professional appointments.
-- Disputed bookings continue to block the slot until Admin resolves the case.
ALTER TABLE public.professional_booking_schedules
  ADD CONSTRAINT professional_booking_schedules_no_overlap
  EXCLUDE USING gist (
    provider_user_id WITH =,
    tstzrange(start_at, end_at, '[)') WITH &&
  )
  WHERE (status IN (
    'pending_payment',
    'paid_held_in_escrow',
    'confirmed_by_talent',
    'in_progress',
    'disputed_hold'
  ));

CREATE INDEX professional_booking_schedules_provider_start_idx
  ON public.professional_booking_schedules(provider_user_id, start_at);

ALTER TABLE public.professional_booking_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.professional_booking_schedules FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.professional_booking_schedules TO service_role;

CREATE OR REPLACE FUNCTION public.sync_professional_booking_schedule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.booking_kind <> 'professional_service' THEN
    RETURN NEW;
  END IF;

  -- Schedule and provider identity are booking-time snapshots. Rescheduling
  -- must be implemented as an explicit, audited workflow, never a direct edit.
  IF TG_OP = 'UPDATE' AND (
    NEW.professional_provider_user_id_snapshot IS DISTINCT FROM OLD.professional_provider_user_id_snapshot
    OR NEW.professional_pricing_unit_snapshot IS DISTINCT FROM OLD.professional_pricing_unit_snapshot
    OR NEW.professional_schedule_start_at IS DISTINCT FROM OLD.professional_schedule_start_at
    OR NEW.professional_schedule_end_at IS DISTINCT FROM OLD.professional_schedule_end_at
    OR NEW.professional_schedule_timezone IS DISTINCT FROM OLD.professional_schedule_timezone
  ) THEN
    RAISE EXCEPTION 'Snapshot penyedia dan jadwal booking Profesional tidak dapat diubah langsung.'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.professional_pricing_unit_snapshot = 'per_project' THEN
    IF NEW.professional_schedule_start_at IS NOT NULL
       OR NEW.professional_schedule_end_at IS NOT NULL
       OR NEW.professional_schedule_timezone IS NOT NULL THEN
      RAISE EXCEPTION 'Pesanan proyek tidak menggunakan slot jadwal booking.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.professional_provider_user_id_snapshot IS NULL
     OR NEW.professional_schedule_start_at IS NULL
     OR NEW.professional_schedule_end_at IS NULL
     OR NEW.professional_schedule_end_at <= NEW.professional_schedule_start_at
     OR NEW.professional_schedule_timezone IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM pg_catalog.pg_timezone_names tz
       WHERE tz.name = NEW.professional_schedule_timezone
     ) THEN
    RAISE EXCEPTION 'Snapshot jadwal dan zona waktu Jasa Profesional tidak valid.'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.professional_booking_schedules s
    WHERE s.booking_id = NEW.id
      AND s.provider_user_id IS DISTINCT FROM NEW.professional_provider_user_id_snapshot
  ) THEN
    RAISE EXCEPTION 'Penyedia pada jadwal booking Profesional tidak boleh diganti.'
      USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.professional_booking_schedules (
    booking_id, provider_user_id, start_at, end_at, timezone, status
  ) VALUES (
    NEW.id,
    NEW.professional_provider_user_id_snapshot,
    NEW.professional_schedule_start_at,
    NEW.professional_schedule_end_at,
    NEW.professional_schedule_timezone,
    NEW.status::text
  )
  ON CONFLICT (booking_id) DO UPDATE
  SET start_at = EXCLUDED.start_at,
      end_at = EXCLUDED.end_at,
      timezone = EXCLUDED.timezone,
      status = EXCLUDED.status,
      updated_at = now();

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_professional_booking_schedule()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_sync_professional_booking_schedule
AFTER INSERT OR UPDATE OF
  booking_kind,
  status,
  professional_provider_user_id_snapshot,
  professional_pricing_unit_snapshot,
  professional_schedule_start_at,
  professional_schedule_end_at,
  professional_schedule_timezone
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.sync_professional_booking_schedule();

COMMENT ON TABLE public.professional_booking_schedules IS
  'Private schedule ledger for fixed-price Professional bookings. Activity availability remains in the existing Activity schedule model.';
COMMENT ON CONSTRAINT professional_booking_schedules_no_overlap
  ON public.professional_booking_schedules IS
  'Prevents overlapping active or disputed bookings for the same Professional provider.';
COMMENT ON FUNCTION public.sync_professional_booking_schedule() IS
  'Maintains the private Professional schedule ledger from immutable booking snapshots and rejects direct snapshot edits; does not enable checkout.';

COMMIT;

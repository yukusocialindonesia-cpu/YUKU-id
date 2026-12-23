-- Phase A of the unified Professional booking compatibility work.
-- Additive only: Activity columns, triggers, RPCs, and payment behavior are unchanged.
-- Professional booking creation remains fail-closed until every consumer is compatible.

BEGIN;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS professional_category_id_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_subcategory_id_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_category_title_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_subcategory_title_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_service_description_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_currency_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_duration_minutes_snapshot integer,
  ADD COLUMN IF NOT EXISTS professional_timezone_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_start_at_snapshot timestamptz,
  ADD COLUMN IF NOT EXISTS professional_end_at_snapshot timestamptz,
  ADD COLUMN IF NOT EXISTS professional_start_date_snapshot date,
  ADD COLUMN IF NOT EXISTS professional_end_date_snapshot date,
  ADD COLUMN IF NOT EXISTS professional_due_at_snapshot timestamptz,
  ADD COLUMN IF NOT EXISTS professional_scope_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS professional_fee_policy_version_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_cancellation_policy_version_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_completion_policy_version_snapshot text,
  ADD COLUMN IF NOT EXISTS professional_customer_idempotency_key uuid;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.bookings'::regclass
      AND conname='bookings_professional_category_snapshot_fk'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_category_snapshot_fk
      FOREIGN KEY (professional_category_id_snapshot)
      REFERENCES public.professional_service_categories(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.bookings'::regclass
      AND conname='bookings_professional_subcategory_snapshot_fk'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_subcategory_snapshot_fk
      FOREIGN KEY (professional_subcategory_id_snapshot)
      REFERENCES public.professional_service_subcategories(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.bookings'::regclass
      AND conname='bookings_professional_pricing_schedule_snapshot_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_professional_pricing_schedule_snapshot_check
      CHECK (
        booking_kind <> 'professional_service'
        OR COALESCE((
          professional_category_id_snapshot IS NOT NULL
          AND professional_subcategory_id_snapshot IS NOT NULL
          AND NULLIF(btrim(professional_category_title_snapshot), '') IS NOT NULL
          AND NULLIF(btrim(professional_subcategory_title_snapshot), '') IS NOT NULL
          AND professional_currency_snapshot = 'IDR'
          AND professional_fee_policy_version_snapshot = 'id_idr_20_80_v1'
          AND NULLIF(btrim(professional_cancellation_policy_version_snapshot), '') IS NOT NULL
          AND NULLIF(btrim(professional_completion_policy_version_snapshot), '') IS NOT NULL
          AND (
            (professional_pricing_unit_snapshot = 'per_hour'
              AND professional_quantity_snapshot BETWEEN 1 AND 12
              AND professional_quantity_snapshot = trunc(professional_quantity_snapshot)
              AND professional_duration_minutes_snapshot = professional_quantity_snapshot * 60
              AND professional_start_at_snapshot IS NOT NULL
              AND professional_end_at_snapshot IS NOT NULL
              AND professional_end_at_snapshot > professional_start_at_snapshot
              AND extract(epoch FROM (professional_end_at_snapshot - professional_start_at_snapshot)) / 60 = professional_duration_minutes_snapshot
              AND NULLIF(btrim(professional_timezone_snapshot), '') IS NOT NULL
              AND professional_start_date_snapshot IS NULL
              AND professional_end_date_snapshot IS NULL
              AND professional_due_at_snapshot IS NULL)
            OR
            (professional_pricing_unit_snapshot = 'per_session'
              AND professional_quantity_snapshot = 1
              AND professional_duration_minutes_snapshot BETWEEN 15 AND 1440
              AND professional_start_at_snapshot IS NOT NULL
              AND professional_end_at_snapshot IS NOT NULL
              AND professional_end_at_snapshot > professional_start_at_snapshot
              AND extract(epoch FROM (professional_end_at_snapshot - professional_start_at_snapshot)) / 60 = professional_duration_minutes_snapshot
              AND NULLIF(btrim(professional_timezone_snapshot), '') IS NOT NULL
              AND professional_start_date_snapshot IS NULL
              AND professional_end_date_snapshot IS NULL
              AND professional_due_at_snapshot IS NULL)
            OR
            (professional_pricing_unit_snapshot = 'per_day'
              AND professional_quantity_snapshot BETWEEN 1 AND 30
              AND professional_quantity_snapshot = trunc(professional_quantity_snapshot)
              AND professional_duration_minutes_snapshot IS NULL
              AND professional_start_date_snapshot IS NOT NULL
              AND professional_end_date_snapshot IS NOT NULL
              AND professional_end_date_snapshot >= professional_start_date_snapshot
              AND professional_quantity_snapshot =
                  (professional_end_date_snapshot - professional_start_date_snapshot + 1)
              AND NULLIF(btrim(professional_timezone_snapshot), '') IS NOT NULL
              AND professional_start_at_snapshot IS NULL
              AND professional_end_at_snapshot IS NULL
              AND professional_due_at_snapshot IS NULL)
            OR
            (professional_pricing_unit_snapshot = 'per_project'
              AND professional_quantity_snapshot = 1
              AND professional_duration_minutes_snapshot IS NULL
              AND professional_due_at_snapshot IS NOT NULL
              AND jsonb_typeof(professional_scope_snapshot) = 'object'
              AND professional_start_at_snapshot IS NULL
              AND professional_end_at_snapshot IS NULL
              AND professional_start_date_snapshot IS NULL
              AND professional_end_date_snapshot IS NULL)
          )
        ), false)
      ) NOT VALID;
  END IF;
END;
$migration$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_professional_customer_idempotency
  ON public.bookings (customer_id, professional_customer_idempotency_key)
  WHERE booking_kind = 'professional_service'
    AND professional_customer_idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_professional_booking_snapshots_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF OLD.booking_kind = 'professional_service'
     AND ROW(
       NEW.professional_talent_service_id,
       NEW.professional_provider_user_id_snapshot,
       NEW.professional_service_title_snapshot,
       NEW.professional_service_description_snapshot,
       NEW.professional_category_id_snapshot,
       NEW.professional_subcategory_id_snapshot,
       NEW.professional_category_title_snapshot,
       NEW.professional_subcategory_title_snapshot,
       NEW.professional_pricing_unit_snapshot,
       NEW.professional_quantity_snapshot,
       NEW.professional_unit_rate_snapshot,
       NEW.professional_currency_snapshot,
       NEW.professional_delivery_mode_snapshot,
       NEW.professional_duration_minutes_snapshot,
       NEW.professional_timezone_snapshot,
       NEW.professional_start_at_snapshot,
       NEW.professional_end_at_snapshot,
       NEW.professional_start_date_snapshot,
       NEW.professional_end_date_snapshot,
       NEW.professional_due_at_snapshot,
       NEW.professional_scope_snapshot,
       NEW.professional_fee_policy_version_snapshot,
       NEW.professional_cancellation_policy_version_snapshot,
       NEW.professional_completion_policy_version_snapshot,
       NEW.professional_customer_idempotency_key
     ) IS DISTINCT FROM ROW(
       OLD.professional_talent_service_id,
       OLD.professional_provider_user_id_snapshot,
       OLD.professional_service_title_snapshot,
       OLD.professional_service_description_snapshot,
       OLD.professional_category_id_snapshot,
       OLD.professional_subcategory_id_snapshot,
       OLD.professional_category_title_snapshot,
       OLD.professional_subcategory_title_snapshot,
       OLD.professional_pricing_unit_snapshot,
       OLD.professional_quantity_snapshot,
       OLD.professional_unit_rate_snapshot,
       OLD.professional_currency_snapshot,
       OLD.professional_delivery_mode_snapshot,
       OLD.professional_duration_minutes_snapshot,
       OLD.professional_timezone_snapshot,
       OLD.professional_start_at_snapshot,
       OLD.professional_end_at_snapshot,
       OLD.professional_start_date_snapshot,
       OLD.professional_end_date_snapshot,
       OLD.professional_due_at_snapshot,
       OLD.professional_scope_snapshot,
       OLD.professional_fee_policy_version_snapshot,
       OLD.professional_cancellation_policy_version_snapshot,
       OLD.professional_completion_policy_version_snapshot,
       OLD.professional_customer_idempotency_key
     ) THEN
    RAISE EXCEPTION
      'Snapshot layanan profesional tidak dapat diubah setelah booking dibuat.'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_professional_booking_snapshots_immutable()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_professional_booking_snapshots_immutable
  ON public.bookings;

CREATE TRIGGER trg_guard_professional_booking_snapshots_immutable
BEFORE UPDATE OF
  professional_talent_service_id,
  professional_provider_user_id_snapshot,
  professional_service_title_snapshot,
  professional_service_description_snapshot,
  professional_category_id_snapshot,
  professional_subcategory_id_snapshot,
  professional_category_title_snapshot,
  professional_subcategory_title_snapshot,
  professional_pricing_unit_snapshot,
  professional_quantity_snapshot,
  professional_unit_rate_snapshot,
  professional_currency_snapshot,
  professional_delivery_mode_snapshot,
  professional_duration_minutes_snapshot,
  professional_timezone_snapshot,
  professional_start_at_snapshot,
  professional_end_at_snapshot,
  professional_start_date_snapshot,
  professional_end_date_snapshot,
  professional_due_at_snapshot,
  professional_scope_snapshot,
  professional_fee_policy_version_snapshot,
  professional_cancellation_policy_version_snapshot,
  professional_completion_policy_version_snapshot,
  professional_customer_idempotency_key
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.guard_professional_booking_snapshots_immutable();

COMMENT ON FUNCTION public.guard_professional_booking_snapshots_immutable() IS
  'Freezes Professional listing, pricing, schedule, scope, policy, and idempotency snapshots after insert; does not change Activity booking behavior.';

COMMIT;

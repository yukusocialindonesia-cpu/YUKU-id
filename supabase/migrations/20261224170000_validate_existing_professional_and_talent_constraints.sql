-- Validate existing constraints after the Production data preflight.
-- This migration is additive: it validates existing rules without changing
-- row values, policies, grants, booking behavior, or payment behavior.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.bookings
    WHERE booking_kind = 'professional_service'
      AND professional_provider_user_id_snapshot IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot validate bookings_professional_provider_snapshot_check: existing rows violate it.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bookings
    WHERE booking_kind = 'professional_service'
      AND (
        professional_talent_service_id IS NULL
        OR NULLIF(BTRIM(professional_service_title_snapshot), '') IS NULL
        OR NULLIF(BTRIM(professional_pricing_unit_snapshot), '') IS NULL
        OR professional_quantity_snapshot IS NULL
        OR professional_quantity_snapshot <= 0
        OR professional_unit_rate_snapshot IS NULL
        OR professional_unit_rate_snapshot <= 0
        OR professional_delivery_mode_snapshot IS NULL
        OR professional_delivery_mode_snapshot NOT IN ('online', 'offline', 'hybrid')
      )
  ) THEN
    RAISE EXCEPTION 'Cannot validate bookings_professional_service_snapshot_check: existing rows violate it.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.professional_talent_services
    WHERE NOT (
      (daily_start_time IS NULL AND daily_end_time IS NULL)
      OR (daily_start_time IS NOT NULL AND daily_end_time IS NOT NULL AND daily_end_time > daily_start_time)
    )
  ) THEN
    RAISE EXCEPTION 'Cannot validate professional_talent_services_daily_hours_check: existing rows violate it.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.professional_talent_services
    WHERE included_revisions IS NOT NULL
      AND (included_revisions < 0 OR included_revisions > 20)
  ) THEN
    RAISE EXCEPTION 'Cannot validate professional_talent_services_included_revisions_check: existing rows violate it.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.professional_talent_services
    WHERE cardinality(project_deliverables) > 20
  ) THEN
    RAISE EXCEPTION 'Cannot validate professional_talent_services_project_deliverables_count_check: existing rows violate it.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.professional_talent_services
    WHERE session_duration_minutes IS NOT NULL
      AND (session_duration_minutes < 15 OR session_duration_minutes > 1440)
  ) THEN
    RAISE EXCEPTION 'Cannot validate professional_talent_services_session_duration_check: existing rows violate it.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.talent_services
    WHERE custom_rate_override IS NOT NULL AND custom_rate_override < 50000
  ) THEN
    RAISE EXCEPTION 'Cannot validate talent_services_custom_rate_min_check: existing rows violate it.';
  END IF;
END;
$$;

ALTER TABLE public.bookings
  VALIDATE CONSTRAINT bookings_professional_provider_snapshot_check;
ALTER TABLE public.bookings
  VALIDATE CONSTRAINT bookings_professional_service_snapshot_check;
ALTER TABLE public.professional_talent_services
  VALIDATE CONSTRAINT professional_talent_services_daily_hours_check;
ALTER TABLE public.professional_talent_services
  VALIDATE CONSTRAINT professional_talent_services_included_revisions_check;
ALTER TABLE public.professional_talent_services
  VALIDATE CONSTRAINT professional_talent_services_project_deliverables_count_check;
ALTER TABLE public.professional_talent_services
  VALIDATE CONSTRAINT professional_talent_services_session_duration_check;
ALTER TABLE public.talent_services
  VALIDATE CONSTRAINT talent_services_custom_rate_min_check;

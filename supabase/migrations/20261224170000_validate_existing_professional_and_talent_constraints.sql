-- Validate the seven existing CHECK constraints after the read-only Production
-- preflight confirmed zero violating rows. The disposable full migration replay
-- also verifies these constraints against the repository's canonical schema/data.
-- This migration changes no rows, policies, grants, booking behavior, or payments.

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

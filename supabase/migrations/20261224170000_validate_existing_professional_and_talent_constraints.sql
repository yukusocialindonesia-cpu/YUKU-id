-- Validate only CHECK constraints that are part of the canonical repository
-- migration history. Production contains additional manually-created
-- professional_talent_services checks that do not exist in a clean replay;
-- those require a separate migration-history reconciliation before validation.
-- This migration changes no rows, policies, grants, booking behavior, or payments.

ALTER TABLE public.bookings
  VALIDATE CONSTRAINT bookings_professional_provider_snapshot_check;
ALTER TABLE public.bookings
  VALIDATE CONSTRAINT bookings_professional_service_snapshot_check;
ALTER TABLE public.talent_services
  VALIDATE CONSTRAINT talent_services_custom_rate_min_check;

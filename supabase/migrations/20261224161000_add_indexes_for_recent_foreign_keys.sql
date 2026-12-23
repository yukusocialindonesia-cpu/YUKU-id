-- Add indexes for foreign keys introduced after the previous FK-index pass.
-- This is a performance-only migration: no row data, RLS, grants, or booking behavior changes.

BEGIN;

CREATE INDEX IF NOT EXISTS idx_bookings_professional_provider_user_snapshot
  ON public.bookings (professional_provider_user_id_snapshot);

CREATE INDEX IF NOT EXISTS idx_bookings_professional_talent_service_id
  ON public.bookings (professional_talent_service_id);

CREATE INDEX IF NOT EXISTS idx_refund_destination_details_customer_id
  ON public.refund_destination_details (customer_id);

CREATE INDEX IF NOT EXISTS idx_professional_provider_profile_review_history_admin_id
  ON public.professional_provider_profile_review_history (admin_id);

CREATE INDEX IF NOT EXISTS idx_professional_provider_profile_change_audit_actor_id
  ON public.professional_provider_profile_change_audit (actor_id);

CREATE INDEX IF NOT EXISTS idx_professional_service_quote_events_actor_id
  ON public.professional_service_quote_events (actor_id);

COMMIT;

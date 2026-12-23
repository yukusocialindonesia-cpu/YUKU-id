-- Cover Professional workflow foreign keys identified by Production Performance Advisor.
-- These indexes support owner/admin joins and FK maintenance without changing row behavior.
CREATE INDEX IF NOT EXISTS idx_professional_completion_requests_admin_reviewed_by
  ON public.professional_completion_requests (admin_reviewed_by);
CREATE INDEX IF NOT EXISTS idx_professional_completion_requests_customer_user_id
  ON public.professional_completion_requests (customer_user_id);
CREATE INDEX IF NOT EXISTS idx_professional_completion_requests_provider_user_id
  ON public.professional_completion_requests (provider_user_id);
CREATE INDEX IF NOT EXISTS idx_professional_project_deliverable_events_actor_user_id
  ON public.professional_project_deliverable_events (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_professional_project_deliverable_events_deliverable_id
  ON public.professional_project_deliverable_events (deliverable_id);
CREATE INDEX IF NOT EXISTS idx_professional_provider_payout_requests_processed_by_admin_id
  ON public.professional_provider_payout_requests (processed_by_admin_id);

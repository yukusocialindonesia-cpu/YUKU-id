-- Cover the admin actor foreign key used by profile-change history lookups.
-- This is additive and does not change row visibility or write behavior.
BEGIN;

CREATE INDEX IF NOT EXISTS idx_professional_provider_profile_pending_change_history_admin_id
  ON public.professional_provider_profile_pending_change_history (admin_id);

COMMIT;

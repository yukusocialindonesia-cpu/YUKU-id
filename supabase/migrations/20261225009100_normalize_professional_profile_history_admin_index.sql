-- PostgreSQL identifiers are limited to 63 bytes. Normalize the
-- automatically truncated legacy index name to a concise stable name.
BEGIN;

ALTER INDEX IF EXISTS public.idx_professional_provider_profile_pending_change_history_admin_
  RENAME TO idx_prof_profile_hist_admin_id;

CREATE INDEX IF NOT EXISTS idx_prof_profile_hist_admin_id
  ON public.professional_provider_profile_pending_change_history (admin_id);

COMMIT;

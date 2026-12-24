BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'professional_provider_profile_pending_change_history'
      AND indexname = 'idx_professional_provider_profile_pending_change_history_admin_id'
  ) THEN
    RAISE EXCEPTION 'Missing index for professional profile change history admin_id foreign key';
  END IF;
END;
$$;

ROLLBACK;

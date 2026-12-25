-- Remove only exact duplicate QRIS read policies.
-- Keep both QRIS submission policies: the legacy initplan migration expects
-- qris_submissions_read_owner_or_admin, while the Finance policy preserves
-- Finance-role access independently of Super Admin access.
BEGIN;

-- These policies have identical predicates and role/action scopes.
-- Retain the explicitly named Finance policies.
DROP POLICY IF EXISTS qris_audit_read_admin
  ON public.qris_payment_audit_logs;
DROP POLICY IF EXISTS qris_settings_read_active_or_admin
  ON public.qris_payment_settings;

COMMIT;

-- Consolidate duplicate permissive policies and avoid per-row auth function evaluation.
-- The effective access rules remain unchanged.
BEGIN;

DROP POLICY IF EXISTS customer_cancellation_case_customer_or_admin_select
  ON public.customer_cancellation_cases;
CREATE POLICY customer_cancellation_case_customer_or_admin_select
  ON public.customer_cancellation_cases
  FOR SELECT TO public
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.is_admin())
  );

-- Keep one canonical owner-or-Finance read policy for QRIS submissions.
DROP POLICY IF EXISTS qris_submissions_read_owner_or_admin
  ON public.qris_payment_submissions;
DROP POLICY IF EXISTS qris_submissions_read_owner_or_finance
  ON public.qris_payment_submissions;
CREATE POLICY qris_submissions_read_owner_or_finance
  ON public.qris_payment_submissions
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.has_admin_permission('finance'::text))
  );

-- These two policies were identical; retain the explicitly named Finance policies.
DROP POLICY IF EXISTS qris_audit_read_admin
  ON public.qris_payment_audit_logs;
DROP POLICY IF EXISTS qris_settings_read_active_or_admin
  ON public.qris_payment_settings;

COMMIT;

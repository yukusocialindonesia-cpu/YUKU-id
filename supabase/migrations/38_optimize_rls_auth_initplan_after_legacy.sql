-- Run after legacy migration 37, which reasserts these policies.
-- Scalar subqueries avoid evaluating auth helpers once per row.
-- Access predicates and role scopes are otherwise unchanged.
BEGIN;

ALTER POLICY customer_cancellation_case_customer_or_admin_select
  ON public.customer_cancellation_cases
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.is_admin())
  );

ALTER POLICY qris_submissions_read_owner_or_admin
  ON public.qris_payment_submissions
  USING (
    customer_id = (SELECT auth.uid())
    OR (SELECT public.is_admin())
  );

COMMIT;

-- Run after the legacy policy reassertion migrations.
-- Apply only when a deployment still has the named policy; some clean replay
-- paths consolidate the QRIS owner/admin policy under a different name.
BEGIN;

DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='customer_cancellation_cases'
      AND policyname='customer_cancellation_case_customer_or_admin_select'
  ) THEN
    EXECUTE $sql$
      ALTER POLICY customer_cancellation_case_customer_or_admin_select
        ON public.customer_cancellation_cases
        USING (
          customer_id = (SELECT auth.uid())
          OR (SELECT public.is_admin())
        )
    $sql$;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='qris_payment_submissions'
      AND policyname='qris_submissions_read_owner_or_admin'
  ) THEN
    EXECUTE $sql$
      ALTER POLICY qris_submissions_read_owner_or_admin
        ON public.qris_payment_submissions
        USING (
          customer_id = (SELECT auth.uid())
          OR (SELECT public.is_admin())
        )
    $sql$;
  END IF;
END;
$migration$;

COMMIT;

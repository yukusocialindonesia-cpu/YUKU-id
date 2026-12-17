-- Regression contract for QRIS Storage upload and cleanup policy scope.
-- Runs only against the disposable local Supabase database in CI.

DO $$
DECLARE
  v_insert_check TEXT;
  v_delete_using TEXT;
BEGIN
  SELECT with_check INTO v_insert_check
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'qris_proof_upload_own_booking'
    AND cmd = 'INSERT';

  IF v_insert_check IS NULL
     OR position('qris-payment-proofs' IN v_insert_check) = 0
     OR position('customer_id' IN v_insert_check) = 0
     OR position('auth.uid()' IN v_insert_check) = 0
     OR position('pending_payment' IN v_insert_check) = 0
     OR position('manual_qris' IN v_insert_check) = 0
     OR position('payment_expires_at' IN v_insert_check) = 0
     OR position('pending_review' IN v_insert_check) = 0 THEN
    RAISE EXCEPTION 'QRIS upload policy is missing owner, route, expiry, or pending-proof guards: %', v_insert_check;
  END IF;

  SELECT qual INTO v_delete_using
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'qris_proof_delete_own_booking_unreferenced'
    AND cmd = 'DELETE';

  IF v_delete_using IS NULL
     OR position('qris-payment-proofs' IN v_delete_using) = 0
     OR position('customer_id' IN v_delete_using) = 0
     OR position('auth.uid()' IN v_delete_using) = 0
     OR position('pending_payment' IN v_delete_using) = 0
     OR position('manual_qris' IN v_delete_using) = 0
     OR position('qris_payment_submissions' IN v_delete_using) = 0
     OR position('proof_storage_path' IN v_delete_using) = 0 THEN
    RAISE EXCEPTION 'QRIS delete policy is missing owner/route or referenced-proof protection: %', v_delete_using;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'qris_proof_read_owner_or_finance'
      AND cmd = 'SELECT'
  ) THEN
    RAISE EXCEPTION 'Existing private QRIS owner/Finance read policy must remain';
  END IF;
END
$$;

SELECT 'qris_storage_policy_contract: PASS' AS result;

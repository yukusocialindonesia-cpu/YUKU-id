-- Disposable-database contract for the manual QRIS and bank-transfer paths.
-- This checks schema/security wiring; it does not simulate real bank settlement.

DO $$
DECLARE
  v_def TEXT;
  v_constraint TEXT;
  v_bucket_public BOOLEAN;
  v_name TEXT;
BEGIN
  -- Required payment tables must exist with RLS enabled.
  FOREACH v_name IN ARRAY ARRAY[
    'qris_payment_settings',
    'qris_payment_submissions',
    'qris_payment_audit_logs',
    'bank_transfer_settings',
    'bank_transfer_payment_instructions',
    'bank_transfer_submissions',
    'bank_transfer_audit_logs'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = v_name
        AND c.relkind = 'r' AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'Payment table missing or RLS disabled: public.%', v_name;
    END IF;
  END LOOP;

  -- Both proof buckets are private; only the QRIS display bucket is public.
  SELECT public INTO v_bucket_public FROM storage.buckets WHERE id = 'qris-payment-proofs';
  IF v_bucket_public IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'QRIS proof bucket must be private';
  END IF;
  SELECT public INTO v_bucket_public FROM storage.buckets WHERE id = 'bank-transfer-payment-proofs';
  IF v_bucket_public IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'Bank-transfer proof bucket must be private';
  END IF;
  SELECT public INTO v_bucket_public FROM storage.buckets WHERE id = 'qris-payment-display';
  IF v_bucket_public IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'QRIS display bucket must remain public';
  END IF;

  -- Required customer and Finance RPCs must exist.
  IF to_regprocedure('public.claim_booking_payment_route(uuid,text)') IS NULL
     OR to_regprocedure('public.get_bank_transfer_instructions(uuid)') IS NULL
     OR to_regprocedure('public.submit_bank_transfer_payment_proof(uuid,text,bigint,text)') IS NULL
     OR to_regprocedure('public.admin_update_bank_transfer_settings(boolean,text,text,text,text)') IS NULL
     OR to_regprocedure('public.admin_review_bank_transfer_payment(uuid,boolean,text,text)') IS NULL
     OR to_regprocedure('public.get_bank_transfer_booking_statuses(uuid[])') IS NULL
     OR to_regprocedure('public.submit_qris_payment_proof(uuid,text,bigint,text)') IS NULL
     OR to_regprocedure('public.admin_update_qris_settings_finance(boolean,text,text,text,text)') IS NULL
     OR to_regprocedure('public.admin_review_qris_payment_finance(uuid,boolean,text,text,text)') IS NULL
  THEN
    RAISE EXCEPTION 'One or more supported manual payment RPCs are missing';
  END IF;

  -- Route claim and customer submission are authenticated-only.
  IF has_function_privilege('anon', 'public.claim_booking_payment_route(uuid,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.claim_booking_payment_route(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.submit_bank_transfer_payment_proof(uuid,text,bigint,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.submit_bank_transfer_payment_proof(uuid,text,bigint,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.submit_qris_payment_proof(uuid,text,bigint,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.submit_qris_payment_proof(uuid,text,bigint,text)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'Customer payment RPC grants are not least-privilege';
  END IF;

  -- Finance wrappers are authenticated-callable but reject non-Finance users in their bodies.
  FOREACH v_name IN ARRAY ARRAY[
    'admin_update_bank_transfer_settings(boolean,text,text,text,text)',
    'admin_review_bank_transfer_payment(uuid,boolean,text,text)',
    'get_bank_transfer_booking_statuses(uuid[])',
    'admin_update_qris_settings_finance(boolean,text,text,text,text)',
    'admin_review_qris_payment_finance(uuid,boolean,text,text,text)'
  ] LOOP
    IF has_function_privilege('anon', 'public.' || v_name, 'EXECUTE')
       OR NOT has_function_privilege('authenticated', 'public.' || v_name, 'EXECUTE') THEN
      RAISE EXCEPTION 'Finance RPC grant mismatch: %', v_name;
    END IF;
  END LOOP;

  v_def := pg_get_functiondef('public.admin_update_bank_transfer_settings(boolean,text,text,text,text)'::regprocedure);
  IF position('has_admin_permission' IN v_def) = 0 OR position('finance' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Bank-transfer settings RPC lacks Finance authorization';
  END IF;
  v_def := pg_get_functiondef('public.admin_review_bank_transfer_payment(uuid,boolean,text,text)'::regprocedure);
  IF position('has_admin_permission' IN v_def) = 0 OR position('finance' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Bank-transfer review RPC lacks Finance authorization';
  END IF;
  v_def := pg_get_functiondef('public.admin_update_qris_settings_finance(boolean,text,text,text,text)'::regprocedure);
  IF position('has_admin_permission' IN v_def) = 0 OR position('finance' IN v_def) = 0 THEN
    RAISE EXCEPTION 'QRIS settings wrapper lacks Finance authorization';
  END IF;
  v_def := pg_get_functiondef('public.admin_review_qris_payment_finance(uuid,boolean,text,text,text)'::regprocedure);
  IF position('has_admin_permission' IN v_def) = 0 OR position('finance' IN v_def) = 0 THEN
    RAISE EXCEPTION 'QRIS review wrapper lacks Finance authorization';
  END IF;

  -- Legacy QRIS implementations must not be directly callable by browser roles.
  IF has_function_privilege('anon', 'public.admin_update_qris_settings(boolean,text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.admin_update_qris_settings(boolean,text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_review_qris_payment(uuid,boolean,text,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.admin_review_qris_payment(uuid,boolean,text,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_review_qris_payment(uuid,boolean,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.admin_review_qris_payment(uuid,boolean,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Legacy QRIS Admin RPC remains directly executable';
  END IF;

  IF to_regprocedure('public.admin_review_qris_payment(uuid,boolean,text,text)') IS NOT NULL
     OR to_regprocedure('public.admin_review_qris_payment_finance(uuid,boolean,text,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy four-argument QRIS review RPC remains installed';
  END IF;

  -- Internal Finance notes are not directly readable by authenticated clients.
  IF has_table_privilege('authenticated', 'public.qris_payment_submissions', 'SELECT')
     OR has_column_privilege('authenticated', 'public.qris_payment_submissions', 'admin_notes', 'SELECT')
     OR has_column_privilege('anon', 'public.qris_payment_submissions', 'admin_notes', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.qris_payment_submissions', 'status', 'SELECT') THEN
    RAISE EXCEPTION 'QRIS submission column grants are not least-privilege';
  END IF;
  IF to_regprocedure('public.admin_list_qris_submission_notes_finance(uuid[])') IS NULL
     OR has_function_privilege('anon', 'public.admin_list_qris_submission_notes_finance(uuid[])', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.admin_list_qris_submission_notes_finance(uuid[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'Finance-only QRIS notes reader is missing or incorrectly granted';
  END IF;
  v_def := pg_get_functiondef('public.notify_qris_proof_rejected()'::regprocedure);
  IF position('customer_message' IN v_def) = 0 OR position('admin_notes' IN v_def) > 0 THEN
    RAISE EXCEPTION 'QRIS rejection notification must use only the customer-facing message';
  END IF;

  -- Server settlement must not be callable by browser roles.
  IF has_function_privilege('anon', 'public.settle_booking_payment(uuid,public.payment_provider_type,text,text,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.settle_booking_payment(uuid,public.payment_provider_type,text,text,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.settle_booking_payment(uuid,public.payment_provider_type,text,text,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Payment settlement RPC is not service-role-only';
  END IF;

  -- Route lock remains immutable once a booking selects a method.
  v_def := pg_get_functiondef('public.claim_booking_payment_route(uuid,text)'::regprocedure);
  IF position('v_booking.payment_route <> p_route' IN v_def) = 0
     OR position('payment_route' IN v_def) = 0 THEN
    RAISE EXCEPTION 'Payment route lock does not protect against route switching';
  END IF;

  -- The supported methods remain present and retired Xendit is absent from the route constraint.
  SELECT pg_get_constraintdef(c.oid) INTO v_constraint
  FROM pg_constraint c
  WHERE c.conrelid = 'public.bookings'::regclass
    AND c.conname = 'bookings_payment_route_check';
  IF v_constraint IS NULL
     OR position('manual_qris' IN v_constraint) = 0
     OR position('manual_bank_transfer' IN v_constraint) = 0
     OR position('xendit' IN lower(v_constraint)) > 0 THEN
    RAISE EXCEPTION 'Booking payment route constraint does not match the supported manual methods: %', v_constraint;
  END IF;

  -- Storage policies must exist for owner upload/read and Finance review.
  FOREACH v_name IN ARRAY ARRAY[
    'qris_proof_upload_own_booking',
    'qris_proof_read_owner_or_finance',
    'bank_transfer_proof_upload_own_booking',
    'bank_transfer_proof_read_owner_or_finance',
    'bank_transfer_proof_delete_own_booking'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname = v_name
    ) THEN
      RAISE EXCEPTION 'Required payment Storage policy is missing: %', v_name;
    END IF;
  END LOOP;

  -- Settlement must still invoke the financial ledger trigger.
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.payments'::regclass
      AND tgname = 'trg_auto_generate_booking_financial_ledgers'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Financial ledger trigger is missing from payments';
  END IF;
END
$$;

SELECT 'payment_methods_security_contract: PASS' AS result;

-- Regression contract for the forward-only Admin/financial guard migration.
DO $test$
DECLARE
  v_booking_guard text;
  v_single_purge text;
  v_ktp_review text;
  v_booking_update_guard text;
  v_refund_rpc text;
  v_dashboard_metrics text;
  v_professional_revision_guard text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'admin_audit_logs'
      AND indexname = 'idx_admin_audit_logs_created_at_id'
  ) THEN
    RAISE EXCEPTION 'Admin audit feed requires a created_at/id pagination index.';
  END IF;

  SELECT pg_get_functiondef('public.guard_booking_status_actor()'::regprocedure)
  INTO v_booking_guard;

  IF position('customer_cancellation_cases' IN v_booking_guard) = 0
     OR position('Pembatalan Customer wajib melalui proses permintaan pembatalan resmi' IN v_booking_guard) = 0 THEN
    RAISE EXCEPTION 'Customer cancellation trigger no longer requires the official cancellation case.';
  END IF;

  SELECT pg_get_functiondef('public.purge_customer_talent_account(uuid,uuid)'::regprocedure)
  INTO v_single_purge;

  IF to_regprocedure('public.purge_bulk_customer_talent_accounts(uuid,uuid[])') IS NOT NULL THEN
    RAISE EXCEPTION 'Bulk account deletion RPC must be removed.';
  END IF;

  IF to_regprocedure('public.get_bulk_customer_talent_cleanup_plan()') IS NOT NULL THEN
    RAISE EXCEPTION 'Bulk account cleanup plan RPC must be removed.';
  END IF;
  IF to_regprocedure('public.has_pending_customer_talent_account_cleanup()') IS NULL THEN
    RAISE EXCEPTION 'Single-account cleanup recovery guard is missing.';
  END IF;

  IF position('public.bookings' IN v_single_purge) = 0
     OR position('public.payments' IN v_single_purge) = 0
     OR position('public.payout_requests' IN v_single_purge) = 0
     OR position('public.refunds' IN v_single_purge) = 0
     OR position('public.reports_complaints' IN v_single_purge) = 0
     OR position('public.talent_earnings' IN v_single_purge) = 0
     OR position('public.payout_earnings_allocations' IN v_single_purge) = 0
     OR position('public.customer_cancellation_cases' IN v_single_purge) = 0 THEN
    RAISE EXCEPTION 'Single-account cleanup is missing one or more financial/operational blockers.';
  END IF;

  IF position('payment_status = ''settled_held''' IN v_booking_guard) = 0
     OR position('public.has_admin_permission(''finance'')' IN v_booking_guard) = 0 THEN
    RAISE EXCEPTION 'Finance payment approval must require a settled provider payment.';
  END IF;

  SELECT pg_get_functiondef('public.validate_booking_update()'::regprocedure)
  INTO v_booking_update_guard;

  IF position('public.has_admin_permission(''finance'')' IN v_booking_update_guard) = 0
     OR position('payment_status = ''refunded''' IN v_booking_update_guard) = 0
     OR position('p.amount = OLD.gross_amount' IN v_booking_update_guard) = 0 THEN
    RAISE EXCEPTION 'Finance full-refund transition must be guarded by processed payment evidence.';
  END IF;

  SELECT pg_get_functiondef('public.admin_process_refund(uuid,refund_status_type,text,text)'::regprocedure)
  INTO v_refund_rpc;

  IF position('v_payment.amount IS DISTINCT FROM v_booking.gross_amount' IN v_refund_rpc) = 0 THEN
    RAISE EXCEPTION 'Full refund must validate payment amount against the booking snapshot.';
  END IF;

  IF position('status_before_dispute = NULL' IN v_refund_rpc) = 0 THEN
    RAISE EXCEPTION 'Full refund must clear the previous dispute snapshot.';
  END IF;

  SELECT pg_get_functiondef('public.get_super_admin_dashboard_metrics()'::regprocedure)
  INTO v_dashboard_metrics;
  IF NOT has_function_privilege('authenticated', 'public.get_super_admin_dashboard_metrics()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.get_super_admin_dashboard_metrics()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Dashboard metrics RPC must be callable only by authenticated users and enforce Super Admin internally.';
  END IF;


  IF position('private.is_super_admin' IN v_dashboard_metrics) = 0
     OR position('commission_records' IN v_dashboard_metrics) = 0
     OR position('net_platform_revenue' IN v_dashboard_metrics) = 0
     OR position('released_to_talent' IN v_dashboard_metrics) = 0
     OR position('public.refunds' IN v_dashboard_metrics) = 0
     OR position('processed' IN v_dashboard_metrics) = 0
     OR position('settled_payments_missing_commission_count' IN v_dashboard_metrics) = 0 THEN
    RAISE EXCEPTION 'Super Admin dashboard metrics must be restricted and ledger-backed.';
  END IF;

  IF position('gmv_completed_paid' IN v_dashboard_metrics) = 0
     OR position('JOIN public.payments p ON p.booking_id = b.id' IN v_dashboard_metrics) > 0 THEN
    RAISE EXCEPTION 'GMV aggregation must count each booking once, even if multiple payment rows exist.';
  END IF;

  SELECT pg_get_functiondef('public.admin_review_ktp(uuid,ktp_status_type,text)'::regprocedure)
  INTO v_ktp_review;

  IF position('admin_audit_logs' IN v_ktp_review) = 0
     OR position('admin_review_ktp' IN v_ktp_review) = 0
     OR position('rejection_reason' IN v_ktp_review) = 0
     OR position('NULLIF(trim(COALESCE(p_reason' IN v_ktp_review) = 0 THEN
    RAISE EXCEPTION 'KTP review RPC must write the normalized rejection reason to the Admin audit log.';
  END IF;

  IF NOT has_function_privilege('authenticated', 'public.admin_review_ktp(uuid,public.ktp_status_type,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_review_ktp(uuid,public.ktp_status_type,text)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.admin_review_ktp(uuid,public.ktp_status_type,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'KTP review RPC must be executable only by authenticated callers; service_role and anon must not have direct access.';
  END IF;

  -- The deployed forward migration enforces rejection reasons at the table boundary.
  -- Assert the active trigger, its non-empty check, and restricted direct execution.
  IF to_regprocedure('public.require_ktp_rejection_reason()') IS NULL THEN
    RAISE EXCEPTION 'KTP rejection reason guard function is missing.';
  END IF;

  IF position('NEW.ktp_verification_status = ''rejected''' IN
       pg_get_functiondef('public.require_ktp_rejection_reason()'::regprocedure)) = 0
     OR position('NULLIF(BTRIM(COALESCE(NEW.ktp_rejection_reason' IN
       pg_get_functiondef('public.require_ktp_rejection_reason()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'KTP rejection reason guard must reject NULL, empty, and whitespace-only reasons.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'user_identities'
      AND t.tgname = 'b_require_ktp_rejection_reason'
      AND NOT t.tgisinternal
      AND t.tgenabled = 'O'
  ) THEN
    RAISE EXCEPTION 'KTP rejection reason trigger must be enabled on user_identities.';
  END IF;

  IF has_function_privilege('authenticated', 'public.require_ktp_rejection_reason()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.require_ktp_rejection_reason()', 'EXECUTE') THEN
    RAISE EXCEPTION 'KTP rejection reason trigger function must not be directly executable through the API.';
  END IF;

  SELECT pg_get_functiondef('public.guard_professional_application_revision()'::regprocedure)
  INTO v_professional_revision_guard;

  IF position('NEW.subcategory_id IS DISTINCT FROM OLD.subcategory_id' IN v_professional_revision_guard) = 0
     OR position('NEW.applicant_id IS DISTINCT FROM OLD.applicant_id' IN v_professional_revision_guard) = 0
     OR position('NEW.verification_checked_by IS DISTINCT FROM OLD.verification_checked_by' IN v_professional_revision_guard) = 0
     OR position('NEW.verification_checked_at IS DISTINCT FROM OLD.verification_checked_at' IN v_professional_revision_guard) = 0
     OR NOT EXISTS (
       SELECT 1
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relname = 'professional_service_applications'
         AND t.tgname = 'trg_guard_professional_application_revision'
         AND NOT t.tgisinternal
         AND t.tgenabled = 'O'
     ) THEN
    RAISE EXCEPTION 'Professional application revision must lock applicant identity, service type, verification attestation, and run before updates.';
  END IF;

  IF has_function_privilege('authenticated', 'public.guard_professional_application_revision()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.guard_professional_application_revision()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Professional application trigger guard must not be directly executable through the API.';
  END IF;
  -- Identity selfie evidence must be immutable while pending/verified and
  -- replacing it after rejection must restart review.
  IF position('NEW.selfie_storage_path IS DISTINCT FROM OLD.selfie_storage_path' IN
       pg_get_functiondef('public.protect_and_verify_user_identities()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'KTP identity guard must protect selfie evidence during review.';
  END IF;

  IF position('OLD.ktp_verification_status = ''rejected''' IN
       pg_get_functiondef('public.protect_and_verify_user_identities()'::regprocedure)) = 0
     OR position('NEW.ktp_verification_status := ''pending_review''' IN
       pg_get_functiondef('public.protect_and_verify_user_identities()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Replacing rejected identity evidence must restart KTP review.';
  END IF;

  IF position('v_has_required_evidence' IN
       pg_get_functiondef('public.protect_and_verify_user_identities()'::regprocedure)) = 0
     OR position('NEW.selfie_storage_path' IN
       pg_get_functiondef('public.protect_and_verify_user_identities()'::regprocedure)) = 0
     OR position('session_user IN' IN
       pg_get_functiondef('public.protect_and_verify_user_identities()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Identity guard must preserve complete KTP/selfie evidence checks and trusted review execution.';
  END IF;
END;
$test$;

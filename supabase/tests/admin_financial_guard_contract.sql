-- Regression contract for the forward-only Admin/financial guard migration.
DO $test$
DECLARE
  v_booking_guard text;
  v_bulk_purge text;
  v_ktp_review text;
BEGIN
  SELECT pg_get_functiondef('public.guard_booking_status_actor()'::regprocedure)
  INTO v_booking_guard;

  IF position('customer_cancellation_cases' IN v_booking_guard) = 0
     OR position('Pembatalan Customer wajib melalui proses permintaan pembatalan resmi' IN v_booking_guard) = 0 THEN
    RAISE EXCEPTION 'Customer cancellation trigger no longer requires the official cancellation case.';
  END IF;

  SELECT pg_get_functiondef('public.purge_bulk_customer_talent_accounts(uuid,uuid[])'::regprocedure)
  INTO v_bulk_purge;

  IF position('public.bookings' IN v_bulk_purge) = 0
     OR position('public.payments' IN v_bulk_purge) = 0
     OR position('public.payout_requests' IN v_bulk_purge) = 0
     OR position('public.refunds' IN v_bulk_purge) = 0
     OR position('public.reports_complaints' IN v_bulk_purge) = 0
     OR position('public.talent_earnings' IN v_bulk_purge) = 0
     OR position('public.payout_earnings_allocations' IN v_bulk_purge) = 0 THEN
    RAISE EXCEPTION 'Bulk account cleanup is missing one or more financial/operational blockers.';
  END IF;

  SELECT pg_get_functiondef('public.admin_review_ktp(uuid,ktp_status_type,text)'::regprocedure)
  INTO v_ktp_review;

  IF position('admin_audit_logs' IN v_ktp_review) = 0
     OR position('admin_review_ktp' IN v_ktp_review) = 0 THEN
    RAISE EXCEPTION 'KTP review RPC must write a Super Admin-visible audit log.';
  END IF;
END;
$test$;

DO $contract$
DECLARE v_booking text; v_qris text; v_case text;
BEGIN
  SELECT pg_get_functiondef('public.notify_customer_booking_created()'::regprocedure) INTO v_booking;
  SELECT pg_get_functiondef('public.notify_customer_qris_proof_submitted()'::regprocedure) INTO v_qris;
  SELECT pg_get_functiondef('public.notify_customer_cancellation_case()'::regprocedure) INTO v_case;
  IF v_booking NOT LIKE '%Booking Berhasil Dibuat%' OR v_booking NOT LIKE '%/riwayat-booking%' THEN
    RAISE EXCEPTION 'Customer booking-created notification contract failed';
  END IF;
  IF v_qris NOT LIKE '%Bukti Pembayaran QRIS Diterima%' OR v_qris NOT LIKE '%/riwayat-booking%' THEN
    RAISE EXCEPTION 'Customer QRIS proof receipt notification contract failed';
  END IF;
  IF v_case NOT LIKE '%Permintaan Pembatalan Tercatat%'
     OR v_case NOT LIKE '%Kasus Pembatalan Menunggu Keputusan%'
     OR v_case NOT LIKE '%Pembaruan Keputusan Pembatalan%'
     OR v_case LIKE '%NEW.admin_notes%' THEN
    RAISE EXCEPTION 'Cancellation notification contract or privacy failed';
  END IF;
  IF has_function_privilege('anon','public.notify_customer_booking_created()','EXECUTE')
     OR has_function_privilege('authenticated','public.notify_customer_booking_created()','EXECUTE')
     OR has_function_privilege('anon','public.notify_customer_qris_proof_submitted()','EXECUTE')
     OR has_function_privilege('authenticated','public.notify_customer_qris_proof_submitted()','EXECUTE')
     OR has_function_privilege('anon','public.notify_customer_cancellation_case()','EXECUTE')
     OR has_function_privilege('authenticated','public.notify_customer_cancellation_case()','EXECUTE') THEN
    RAISE EXCEPTION 'Notification trigger helpers must not be directly executable by clients';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.bookings'::regclass AND tgname='trg_notify_customer_booking_created' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.qris_payment_submissions'::regclass AND tgname='trg_notify_customer_qris_proof_submitted' AND NOT tgisinternal)
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.customer_cancellation_cases'::regclass AND tgname='trg_notify_customer_cancellation_case' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'A customer notification trigger is missing';
  END IF;
END;
$contract$;
SELECT 'customer_booking_payment_notification_contract: PASS' AS result;

DO $contract$
DECLARE v_expiry text; v_review text;
BEGIN
  SELECT pg_get_functiondef('public.expire_stale_booking_reservations()'::regprocedure) INTO v_expiry;
  SELECT pg_get_functiondef('public.admin_review_qris_payment(uuid,boolean,text,text,text)'::regprocedure) INTO v_review;
  IF v_expiry NOT LIKE '%s.status = ''pending_review''%'
     OR v_expiry NOT LIKE '%s.booking_id = bookings.id%' THEN
    RAISE EXCEPTION 'Expiry worker must preserve bookings with pending QRIS proof';
  END IF;
  IF v_review LIKE '%v_booking.payment_expires_at <= NOW()%'
     OR v_review NOT LIKE '%Finance may finish reviewing that valid submission%' THEN
    RAISE EXCEPTION 'Finance review must remain available for a proof submitted before expiry';
  END IF;
  IF NOT has_column_privilege('authenticated','public.qris_payment_submissions','customer_message','SELECT')
     OR has_column_privilege('authenticated','public.qris_payment_submissions','admin_notes','SELECT') THEN
    RAISE EXCEPTION 'Customer feedback visibility/privacy contract failed';
  END IF;
END;
$contract$;
SELECT 'qris_pending_review_expiry_contract: PASS' AS result;

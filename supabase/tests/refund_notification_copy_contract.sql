DO $$
DECLARE v_booking text; v_refund text;
BEGIN
  SELECT pg_get_functiondef('public.notify_on_booking_status_change()'::regprocedure) INTO v_booking;
  SELECT pg_get_functiondef('public.notify_refund_processed()'::regprocedure) INTO v_refund;
  IF v_booking NOT LIKE '%Pengembalian dana penuh telah diajukan dan menunggu diproses Finance YUKU%' THEN
    RAISE EXCEPTION 'Talent cancellation notification must explain the refund process';
  END IF;
  IF v_refund NOT LIKE '%replace(to_char(NEW.refund_amount%' THEN
    RAISE EXCEPTION 'Refund amount must use Indonesian thousands separators';
  END IF;
END;
$$;
SELECT 'refund_notification_copy_contract: PASS' AS result;

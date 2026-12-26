DO $$
DECLARE
  v_booking text;
  v_refund text;
  v_old_cancel text := '      ''Booking '' || NEW.booking_code || '' dibatalkan oleh Talent.'',' || chr(10);
  v_new_cancel text := '      ''Booking '' || NEW.booking_code || '' dibatalkan oleh Talent. Pengembalian dana penuh telah diajukan dan menunggu diproses Finance YUKU.'',' || chr(10);
  v_old_amount text := '      ''Refund sebesar Rp '' || TO_CHAR(NEW.refund_amount, ''FM999,999,999'') ||' || chr(10);
  v_new_amount text := '      ''Refund sebesar Rp '' || replace(to_char(NEW.refund_amount, ''FM999,999,999,999''), '','', ''.'') ||' || chr(10);
BEGIN
  SELECT pg_get_functiondef('public.notify_on_booking_status_change()'::regprocedure) INTO v_booking;
  IF position('Pengembalian dana penuh telah diajukan' in v_booking) = 0 THEN
    IF position(v_old_cancel in v_booking) = 0 THEN
      RAISE EXCEPTION 'Talent cancellation notification text not found; migration stopped safely.';
    END IF;
    v_booking := replace(v_booking, v_old_cancel, v_new_cancel);
    EXECUTE v_booking;
  END IF;

  SELECT pg_get_functiondef('public.notify_refund_processed()'::regprocedure) INTO v_refund;
  IF position('replace(to_char(NEW.refund_amount' in v_refund) = 0 THEN
    IF position(v_old_amount in v_refund) = 0 THEN
      RAISE EXCEPTION 'Refund amount format not found; migration stopped safely.';
    END IF;
    v_refund := replace(v_refund, v_old_amount, v_new_amount);
    EXECUTE v_refund;
  END IF;
END;
$$;

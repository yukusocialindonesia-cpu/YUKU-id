-- Contract: expired unpaid bookings notify the Customer and use the current escrow copy.
DO $contract$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef('public.notify_on_booking_status_change()'::regprocedure)
    INTO v_definition;

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'Booking status notification function is missing';
  END IF;

  IF position('ELSIF NEW.status = ''expired'' THEN' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expired booking notification branch is missing';
  END IF;

  IF position('Batas waktu pembayaran 15 menit telah berakhir' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expired booking notification does not explain the 15-minute reservation expiry';
  END IF;

  IF position('Dana 80%% akan tersedia di saldo Talent setelah pelepasan escrow selesai' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Talent escrow notification copy is not up to date';
  END IF;

  IF position('masa tunggu 24 jam' IN v_definition) > 0 THEN
    RAISE EXCEPTION 'Stale 24-hour escrow notification copy remains';
  END IF;
END;
$contract$;

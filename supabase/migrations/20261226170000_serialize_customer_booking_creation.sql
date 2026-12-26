-- Serialize booking creation per Customer before checking for an existing
-- unexpired pending-payment reservation. This closes the concurrent-request
-- race while preserving the existing booking, pricing, and availability rules.
DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$
  IF EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.customer_id = v_customer_id
      AND b.status = 'pending_payment'::public.booking_status_type
      AND b.payment_expires_at > NOW()
  ) THEN
    RAISE EXCEPTION 'Anda masih memiliki booking yang menunggu pembayaran. Selesaikan atau tunggu kedaluwarsa sebelum membuat booking baru.';
  END IF;
$old$;
  v_new text := $new$
  -- Lock the Customer row before checking pending bookings. Concurrent
  -- booking requests for the same Customer now serialize on this row.
  PERFORM 1
  FROM public.users
  WHERE id = v_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer account is not available';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.customer_id = v_customer_id
      AND b.status = 'pending_payment'::public.booking_status_type
      AND b.payment_expires_at > NOW()
  ) THEN
    RAISE EXCEPTION 'Anda masih memiliki booking yang menunggu pembayaran. Selesaikan atau tunggu kedaluwarsa sebelum membuat booking baru.';
  END IF;
$new$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamp with time zone,numeric,text,text)'::regprocedure
  ) INTO v_definition;

  IF position('FOR UPDATE' IN v_definition) > 0
     AND position('Lock the Customer row before checking pending bookings' IN v_definition) > 0 THEN
    RETURN;
  END IF;

  IF position(v_old IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected pending-booking guard was not found; refusing to rewrite create_booking';
  END IF;

  v_definition := replace(v_definition, v_old, v_new);
  IF position('Lock the Customer row before checking pending bookings' IN v_definition) = 0
     OR position('FOR UPDATE' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Could not safely add Customer booking lock';
  END IF;

  EXECUTE v_definition;
END;
$migration$;

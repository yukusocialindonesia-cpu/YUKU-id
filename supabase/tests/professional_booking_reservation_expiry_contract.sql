-- Contract for Professional unpaid reservation expiry.
DO $$
DECLARE
  v_guard text;
  v_expiry text;
BEGIN
  SELECT pg_get_functiondef('public.guard_activity_only_booking_payment_path()'::regprocedure)
    INTO v_guard;
  SELECT pg_get_functiondef('public.expire_stale_professional_booking_reservations()'::regprocedure)
    INTO v_expiry;

  IF position('OLD.status = ''pending_payment''' IN v_guard) = 0
     OR position('NEW.status = ''expired''' IN v_guard) = 0
     OR position('v_trusted_backend' IN v_guard) = 0 THEN
    RAISE EXCEPTION 'Professional expiry status transition must be restricted to trusted backend.';
  END IF;

  IF position('booking_kind = ''professional_service''' IN v_expiry) = 0
     OR position('payment_expires_at <= now()' IN v_expiry) = 0
     OR position('FOR UPDATE SKIP LOCKED' IN v_expiry) = 0 THEN
    RAISE EXCEPTION 'Professional expiry worker must lock and expire only due Professional reservations.';
  END IF;

  IF has_function_privilege('anon','public.expire_stale_professional_booking_reservations()','EXECUTE')
     OR has_function_privilege('authenticated','public.expire_stale_professional_booking_reservations()','EXECUTE') THEN
    RAISE EXCEPTION 'Professional expiry worker must not be executable by client roles.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM cron.job
    WHERE jobname='professional-stale-booking-reservations'
      AND active
      AND command ilike '%expire_stale_professional_booking_reservations%'
  ) THEN
    RAISE EXCEPTION 'Professional reservation expiry cron is not active.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.bookings'::regclass
      AND tgname='trg_sync_professional_booking_schedule'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Booking expiry must synchronize the Professional schedule ledger.';
  END IF;
END;
$$;

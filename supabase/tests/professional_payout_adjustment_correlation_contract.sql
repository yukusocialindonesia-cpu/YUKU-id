-- Contract: Professional payout allocation must correlate adjustments to the outer earning.
DO $contract$
DECLARE
  v_def text;
BEGIN
  v_def := pg_get_functiondef('public.allocate_payout_earnings_after_insert()'::regprocedure);
  IF position('adj.earning_id = earning.id' in v_def) = 0 THEN
    RAISE EXCEPTION 'Professional payout allocation does not correlate adjustments to the outer earning row';
  END IF;
  IF position('adj.earning_id = id' in v_def) > 0 THEN
    RAISE EXCEPTION 'Ambiguous unqualified earning id remains in Professional adjustment lookup';
  END IF;
  IF position('IF v_take <= 0 THEN CONTINUE;' in v_def) = 0 THEN
    RAISE EXCEPTION 'Professional payout allocator must skip zero-value allocations';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.bookings'::regclass
      AND tgname = 'trg_guard_professional_booking_creation_disabled'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Professional fixed/day/hour checkout guard must remain enabled';
  END IF;
END;
$contract$;

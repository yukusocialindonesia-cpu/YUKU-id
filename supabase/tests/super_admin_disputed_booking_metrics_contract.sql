-- Disputed bookings have a dedicated Admin metric and remain included in held escrow.
DO $test$
DECLARE
  v_definition text;
  v_active_pos integer;
  v_disputed_pos integer;
  v_active_expression text;
  v_disputed_expression text;
BEGIN
  IF to_regprocedure('public.get_super_admin_dashboard_metrics()') IS NULL THEN
    RAISE EXCEPTION 'Super Admin dashboard metrics RPC is missing';
  END IF;

  v_definition := pg_get_functiondef('public.get_super_admin_dashboard_metrics()'::regprocedure);
  v_active_pos := strpos(v_definition, '''active_bookings''');
  v_disputed_pos := strpos(v_definition, '''disputed_bookings''');

  IF v_active_pos = 0 OR v_disputed_pos = 0 OR v_disputed_pos <= v_active_pos THEN
    RAISE EXCEPTION 'Dashboard metrics must expose active_bookings and a separate disputed_bookings key';
  END IF;

  v_active_expression := substring(v_definition FROM v_active_pos FOR v_disputed_pos - v_active_pos);
  v_disputed_expression := substring(v_definition FROM v_disputed_pos FOR 500);

  IF v_active_expression ILIKE '%disputed_hold%' THEN
    RAISE EXCEPTION 'Disputed bookings must not be included in the active_bookings metric';
  END IF;

  IF v_disputed_expression NOT ILIKE '%disputed_hold%'
     OR v_disputed_expression NOT ILIKE '%public.bookings%' THEN
    RAISE EXCEPTION 'disputed_bookings must count bookings in disputed_hold state';
  END IF;

  IF v_definition NOT ILIKE '%escrow_amount_held%'
     OR v_definition NOT ILIKE '%payment_status IN%'
     OR v_definition NOT ILIKE '%disputed_hold%' THEN
    RAISE EXCEPTION 'Separating operational metrics must not remove disputed-held funds from escrow_amount_held';
  END IF;

  IF v_definition NOT ILIKE '%auth.uid()%'
     OR v_definition NOT ILIKE '%private.is_super_admin(auth.uid())%'
     OR v_definition NOT ILIKE '%SECURITY DEFINER%'
     OR v_definition NOT ILIKE '%search_path%' THEN
    RAISE EXCEPTION 'Super Admin metrics must retain caller authorization and pinned SECURITY DEFINER search_path';
  END IF;

  RAISE NOTICE 'PASS: disputed bookings are separately counted while disputed escrow remains held';
END;
$test$;

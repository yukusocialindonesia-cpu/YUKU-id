-- Affiliate rate must remain Admin-controlled; never fall back to a fixed percentage.
DO $$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef('public.auto_generate_booking_financial_ledgers()'::regprocedure)
  INTO v_definition;

  IF v_definition IS NULL THEN
    RAISE EXCEPTION 'Affiliate ledger trigger function is missing.';
  END IF;

  IF v_definition !~ 'v_referral_percent NUMERIC\(5,2\) := 0'
     OR v_definition !~ 'v_referral_enabled BOOLEAN := FALSE' THEN
    RAISE EXCEPTION 'Affiliate fallback must be 0 percent and disabled.';
  END IF;

  IF v_definition ~* 'COALESCE\(v_referral_percent,\s*10(\.00)?\)'
     OR v_definition ~* 'v_referral_percent NUMERIC\(5,2\) := 10(\.00)?' THEN
    RAISE EXCEPTION 'Hard-coded 10 percent Affiliate fallback is forbidden.';
  END IF;

  IF v_definition !~ 'COALESCE\(v_referral_percent,\s*0\)'
     OR v_definition !~ 'COALESCE\(v_referral_enabled,\s*FALSE\)' THEN
    RAISE EXCEPTION 'Missing/NULL Affiliate settings must fail closed.';
  END IF;
END;
$$;

-- Ensure professional quote requests reject inactive customer accounts.
DO $test$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef('public.create_professional_quote_request(uuid,text)'::regprocedure)
    INTO v_def;
  IF v_def NOT ILIKE '%public.users%'
     OR v_def NOT ILIKE '%account_status%'
     OR v_def NOT ILIKE '%active%'
     OR v_def NOT ILIKE '%v_customer%' THEN
    RAISE EXCEPTION 'Professional quote creation must verify the requesting customer account is active.';
  END IF;
END;
$test$;

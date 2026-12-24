-- Quote RPCs must constrain target selection by owner before acquiring row locks.
DO $$
DECLARE
  v_accept text := pg_get_functiondef('public.accept_professional_quote_offer(uuid)'::regprocedure);
  v_decline text := pg_get_functiondef('public.decline_professional_quote_request(uuid,text)'::regprocedure);
  v_withdraw text := pg_get_functiondef('public.withdraw_professional_quote_request(uuid)'::regprocedure);
BEGIN
  IF position('customer_id = auth.uid()' IN v_accept) = 0
     OR position('customer_id = auth.uid()' IN v_accept) > position('FOR UPDATE' IN v_accept) THEN
    RAISE EXCEPTION 'Quote acceptance must scope customer ownership before row lock';
  END IF;
  IF position('provider_id = auth.uid()' IN v_decline) = 0
     OR position('provider_id = auth.uid()' IN v_decline) > position('FOR UPDATE' IN v_decline) THEN
    RAISE EXCEPTION 'Quote decline must scope provider ownership before row lock';
  END IF;
  IF position('customer_id = auth.uid()' IN v_withdraw) = 0
     OR position('customer_id = auth.uid()' IN v_withdraw) > position('FOR UPDATE' IN v_withdraw) THEN
    RAISE EXCEPTION 'Quote withdrawal must scope customer ownership before row lock';
  END IF;
END;
$$;

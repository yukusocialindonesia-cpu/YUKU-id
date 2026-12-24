-- submit_professional_quote_offer must scope its target lookup by provider
-- before acquiring a row lock, preventing quote-ID existence probing.
DO $$
DECLARE
  v_definition text := pg_get_functiondef(
    'public.submit_professional_quote_offer(uuid,bigint,text,timestamp with time zone)'::regprocedure
  );
  v_owner_filter integer;
  v_row_lock integer;
  v_generic_denial integer;
BEGIN
  v_owner_filter := position('provider_id = auth.uid()' IN v_definition);
  v_row_lock := position('FOR UPDATE' IN v_definition);
  v_generic_denial := position(
    'Permintaan penawaran tidak ditemukan atau bukan ditujukan kepada akun ini.'
    IN v_definition
  );

  IF v_owner_filter = 0 OR v_row_lock = 0 OR v_owner_filter > v_row_lock THEN
    RAISE EXCEPTION 'Professional quote offer lookup must filter provider ownership before row lock';
  END IF;
  IF v_generic_denial = 0 THEN
    RAISE EXCEPTION 'Professional quote offer must use a generic non-owner/no-row denial';
  END IF;
END;
$$;

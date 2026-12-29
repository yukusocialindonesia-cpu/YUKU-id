-- Ensure account-scoped SECURITY DEFINER actions reject inactive users at
-- function entry, before idempotency lookups, expiry handling, or private reads.
-- Reuse each deployed function definition and insert only the guard immediately
-- after its outer BEGIN, preserving its signature, return type, and business logic.
DO $migration$
DECLARE
  v_signature text;
  v_definition text;
  v_patched text;
  v_begin_count integer;
  v_signatures text[] := ARRAY[
    'public.request_professional_payout(bigint,uuid)',
    'public.request_talent_payout(bigint,text,text,text,uuid)',
    'public.request_professional_provider_payout(bigint,text,text,text,uuid)',
    'public.request_talent_payout_from_verified_destination(bigint,uuid)',
    'public.accept_professional_quote_offer(uuid)',
    'public.confirm_professional_booking_completion(uuid)'
  ];
BEGIN
  FOREACH v_signature IN ARRAY v_signatures LOOP
    IF to_regprocedure(v_signature) IS NULL THEN
      RAISE EXCEPTION 'Required function signature not found: %', v_signature;
    END IF;

    v_definition := pg_get_functiondef(to_regprocedure(v_signature));

    v_begin_count :=
      (length(lower(v_definition)) -
       length(replace(lower(v_definition), E'\nbegin\n', ''))) /
      length(E'\nbegin\n');

    IF v_begin_count < 1 THEN
      RAISE EXCEPTION 'Outer BEGIN not found in %', v_signature;
    END IF;

    IF position('private.is_current_user_active()' in v_definition) > 0
       AND position(E'\nBEGIN\n  IF auth.uid() IS NULL OR NOT private.is_current_user_active()' in v_definition) > 0 THEN
      CONTINUE;
    END IF;

    v_patched := regexp_replace(
      v_definition,
      E'\n(begin)\n',
      E'\n\1\n  IF auth.uid() IS NULL OR NOT private.is_current_user_active() THEN\n    RAISE EXCEPTION ''Akun tidak aktif atau sesi login tidak tersedia.'' USING ERRCODE = ''42501'';\n  END IF;\n',
      'i'
    );

    IF v_patched = v_definition THEN
      RAISE EXCEPTION 'Could not insert active-account guard into %', v_signature;
    END IF;

    EXECUTE v_patched;
  END LOOP;
END;
$migration$;

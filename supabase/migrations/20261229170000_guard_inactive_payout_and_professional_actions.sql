-- Close ordering gaps: these SECURITY DEFINER workflows must reject inactive
-- accounts before idempotency lookups, expiry handling, or private-row reads.
-- Patch the current definitions in-place so their existing business logic and
-- return contracts remain byte-for-byte unchanged outside the guard insertion.
DO $migration$
DECLARE
  v_signature text;
  v_anchor text;
  v_replacement text;
  v_definition text;
  v_patched text;
  v_count integer;
  v_patches record;
BEGIN
  FOR v_patches IN
    SELECT * FROM (VALUES
      (
        'public.request_professional_payout(bigint,uuid)',
        E'BEGIN\n  IF v_actor IS NULL THEN RAISE EXCEPTION ''Login diperlukan.'' USING ERRCODE=''28000''; END IF;',
        E'BEGIN\n  IF v_actor IS NULL OR NOT private.is_current_user_active() THEN RAISE EXCEPTION ''Akun tidak aktif atau sesi login tidak tersedia.'' USING ERRCODE=''42501''; END IF;'
      ),
      (
        'public.request_talent_payout(bigint,text,text,text,uuid)',
        E'BEGIN\n  IF actor IS NULL THEN RAISE EXCEPTION ''Authentication required.'' USING ERRCODE=''28000''; END IF;',
        E'BEGIN\n  IF actor IS NULL OR NOT private.is_current_user_active() THEN RAISE EXCEPTION ''Akun tidak aktif atau sesi login tidak tersedia.'' USING ERRCODE=''42501''; END IF;'
      ),
      (
        'public.request_professional_provider_payout(bigint,text,text,text,uuid)',
        E'BEGIN\n  SELECT * INTO d FROM public.professional_provider_payout_destinations',
        E'BEGIN\n  IF auth.uid() IS NULL OR NOT private.is_current_user_active() THEN RAISE EXCEPTION ''Akun tidak aktif atau sesi login tidak tersedia.'' USING ERRCODE=''42501''; END IF;\n  SELECT * INTO d FROM public.professional_provider_payout_destinations'
      ),
      (
        'public.request_talent_payout_from_verified_destination(bigint,uuid)',
        E'BEGIN\n  IF actor IS NULL THEN\n    RAISE EXCEPTION ''Login diperlukan.'' USING ERRCODE=''28000'';\n  END IF;',
        E'BEGIN\n  IF actor IS NULL OR NOT private.is_current_user_active() THEN\n    RAISE EXCEPTION ''Akun tidak aktif atau sesi login tidak tersedia.'' USING ERRCODE=''42501'';\n  END IF;'
      ),
      (
        'public.accept_professional_quote_offer(uuid)',
        E'begin\n  if auth.uid() is null then\n    raise exception ''Login diperlukan.'' using errcode = ''28000'';\n  end if;',
        E'begin\n  if auth.uid() is null OR NOT private.is_current_user_active() then\n    raise exception ''Akun tidak aktif atau sesi login tidak tersedia.'' using errcode = ''42501'';\n  end if;'
      ),
      (
        'public.confirm_professional_booking_completion(uuid)',
        E'BEGIN\n  IF v_actor IS NULL THEN\n    RAISE EXCEPTION ''Login diperlukan.'' USING ERRCODE = ''28000'';\n  END IF;',
        E'BEGIN\n  IF v_actor IS NULL OR NOT private.is_current_user_active() THEN\n    RAISE EXCEPTION ''Akun tidak aktif atau sesi login tidak tersedia.'' USING ERRCODE = ''42501'';\n  END IF;'
      )
    ) AS patches(signature, anchor, replacement)
  LOOP
    v_signature := v_patches.signature;
    v_anchor := v_patches.anchor;
    v_replacement := v_patches.replacement;
    IF to_regprocedure(v_signature) IS NULL THEN
      RAISE EXCEPTION 'Required function signature not found: %', v_signature;
    END IF;
    v_definition := pg_get_functiondef(to_regprocedure(v_signature));
    v_count := (length(v_definition) - length(replace(v_definition, v_anchor, ''))) / length(v_anchor);
    IF v_count <> 1 THEN
      RAISE EXCEPTION 'Expected exactly one guard insertion point in %, found %', v_signature, v_count;
    END IF;
    v_patched := replace(v_definition, v_anchor, v_replacement);
    EXECUTE v_patched;
  END LOOP;
END;
$migration$;

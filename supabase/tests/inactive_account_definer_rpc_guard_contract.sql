-- Contract for account-scoped SECURITY DEFINER RPC guards.
-- Runs only against the disposable local Supabase database after migration replay.
DO $test$
DECLARE
  v_signature text;
  v_definition text;
  v_begin_pos integer;
  v_after_begin text;
  v_read_signatures text[] := ARRAY[
    'public.get_my_customer_cancellation_cases()',
    'public.get_my_professional_payout_destination()',
    'public.get_my_talent_payout_destination()',
    'public.get_booking_confirmation_deadline(uuid)',
    'public.get_bank_transfer_instructions(uuid)',
    'public.get_my_community_deletable_content()'
  ];
  v_action_signatures text[] := ARRAY[
    'public.request_professional_payout(bigint,uuid)',
    'public.request_talent_payout(bigint,text,text,text,uuid)',
    'public.request_professional_provider_payout(bigint,text,text,text,uuid)',
    'public.request_talent_payout_from_verified_destination(bigint,uuid)',
    'public.accept_professional_quote_offer(uuid)',
    'public.confirm_professional_booking_completion(uuid)'
  ];
  v_active_helper text;
BEGIN
  -- The shared helper deliberately allows onboarding accounts, but not
  -- suspended/banned accounts. Keep this contract explicit.
  v_active_helper := pg_get_functiondef('private.is_current_user_active()'::regprocedure);
  IF v_active_helper IS NULL
     OR v_active_helper NOT ILIKE '%active%'
     OR v_active_helper NOT ILIKE '%pending_verification%'
     OR v_active_helper ILIKE '%suspended%'
     OR v_active_helper ILIKE '%banned%' THEN
    RAISE EXCEPTION 'Active-account helper must allow active/pending_verification and deny suspended/banned by its allowlist semantics';
  END IF;

  FOREACH v_signature IN ARRAY v_read_signatures LOOP
    IF to_regprocedure(v_signature) IS NULL THEN
      RAISE EXCEPTION 'Missing account-scoped read RPC: %', v_signature;
    END IF;
    v_definition := pg_get_functiondef(to_regprocedure(v_signature));
    IF v_definition NOT ILIKE '%private.is_current_user_active()%'
       OR v_definition NOT ILIKE '%auth.uid()%' THEN
      RAISE EXCEPTION 'Read RPC lacks caller identity and active-account guard: %', v_signature;
    END IF;
  END LOOP;

  FOREACH v_signature IN ARRAY v_action_signatures LOOP
    IF to_regprocedure(v_signature) IS NULL THEN
      RAISE EXCEPTION 'Missing account-scoped action RPC: %', v_signature;
    END IF;
    v_definition := pg_get_functiondef(to_regprocedure(v_signature));
    v_begin_pos := strpos(lower(v_definition), E'\nbegin\n');
    IF v_begin_pos = 0 THEN
      RAISE EXCEPTION 'Outer BEGIN not found in action RPC: %', v_signature;
    END IF;

    v_after_begin := ltrim(substring(v_definition from v_begin_pos + length(E'\nbegin\n')));
    IF left(lower(v_after_begin), length('if auth.uid() is null or not private.is_current_user_active() then'))
       <> 'if auth.uid() is null or not private.is_current_user_active() then' THEN
      RAISE EXCEPTION 'Inactive-account guard is not the first executable statement in action RPC: %', v_signature;
    END IF;
  END LOOP;

  RAISE NOTICE 'PASS: all 12 account-scoped SECURITY DEFINER RPCs enforce the active-account boundary; pending verification remains allowed by the shared helper';
END;
$test$;

-- Fail-closed payout boundary contract.
DO $test$
DECLARE
  v_function text;
  v_trigger_count integer;
  v_trigger_definition text;
BEGIN
  SELECT pg_get_functiondef('public.guard_professional_provider_payout_disabled()'::regprocedure)
    INTO v_function;

  IF position('professional_provider' IN v_function) = 0
     OR position('Payout profesional belum tersedia' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Professional payout must be explicitly rejected until shared payout consumers are upgraded.';
  END IF;

  IF position('NEW.beneficiary_user_id IS DISTINCT FROM OLD.beneficiary_user_id' IN v_function) = 0
     OR position('NEW.talent_id IS DISTINCT FROM OLD.talent_id' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Payout beneficiary identity must be immutable after request creation.';
  END IF;

  -- Legacy Talent payout RPCs may omit the additive beneficiary columns.
  -- The BEFORE trigger must populate them from the existing talent_id.
  IF position('NEW.beneficiary_kind := ''talent''' IN v_function) = 0
     OR position('NEW.beneficiary_user_id := NEW.talent_id' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Legacy Talent payout inserts would fail the new beneficiary NOT NULL constraints.';
  END IF;

  SELECT count(*), max(pg_get_triggerdef(oid))
    INTO v_trigger_count, v_trigger_definition
  FROM pg_trigger
  WHERE tgrelid = 'public.payout_requests'::regclass
    AND tgname = 'trg_guard_professional_provider_payout_disabled'
    AND NOT tgisinternal;

  IF v_trigger_count <> 1
     OR v_trigger_definition NOT ILIKE '%BEFORE INSERT OR UPDATE OF beneficiary_kind, beneficiary_user_id, talent_id%' THEN
    RAISE EXCEPTION 'Fail-closed payout trigger is missing or does not cover legacy inserts and beneficiary changes.';
  END IF;

  IF has_function_privilege('anon', 'public.guard_professional_provider_payout_disabled()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.guard_professional_provider_payout_disabled()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Client roles must not execute the payout guard directly.';
  END IF;
END;
$test$;

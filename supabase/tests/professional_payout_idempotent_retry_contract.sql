-- The idempotency replay must be checked before mutable provider eligibility.
DO $$
DECLARE
  v_definition text := pg_get_functiondef(
    'public.request_professional_provider_payout(bigint,text,text,text,uuid)'::regprocedure
  );
  v_existing_lookup integer;
  v_owner_check integer;
  v_return_existing integer;
  v_eligibility_check integer;
  v_insert_new integer;
BEGIN
  v_existing_lookup := position('WHERE idempotency_key = p_idempotency_key' IN v_definition);
  v_owner_check := position('v_existing.provider_user_id <> v_actor' IN v_definition);
  v_return_existing := position('RETURN v_existing.id' IN v_definition);
  v_eligibility_check := position('IF NOT EXISTS (' IN v_definition);
  v_insert_new := position('INSERT INTO public.professional_provider_payout_requests' IN v_definition);

  IF v_existing_lookup = 0 OR v_owner_check = 0 OR v_return_existing = 0
     OR v_eligibility_check = 0 OR v_insert_new = 0
     OR v_existing_lookup > v_owner_check
     OR v_owner_check > v_return_existing
     OR v_return_existing > v_eligibility_check
     OR v_eligibility_check > v_insert_new THEN
    RAISE EXCEPTION 'Professional payout must validate and return an exact owned idempotent retry before checking eligibility or inserting a new request';
  END IF;

  IF position('pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0))' IN v_definition) = 0
     OR position('v_existing.amount <> p_amount' IN v_definition) = 0
     OR position('v_existing.bank_account_number <> trim(p_bank_account_number)' IN v_definition) = 0
     OR position('v_existing.bank_account_holder_name <> trim(p_bank_account_holder_name)' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Professional payout retry must retain serialization and exact payload matching';
  END IF;
END;
$$;

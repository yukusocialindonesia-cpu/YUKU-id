DO $$
DECLARE
  v_offer text := pg_get_functiondef('public.submit_professional_quote_offer(uuid,bigint,text,timestamp with time zone)'::regprocedure);
  v_decide text := pg_get_functiondef('public.customer_decide_professional_project_deliverable(uuid,text,text)'::regprocedure);
  v_submit text := pg_get_functiondef('public.submit_professional_project_deliverable(uuid,text,text[])'::regprocedure);
BEGIN
  IF position('provider_id = auth.uid()' IN v_offer) = 0
     OR position('provider_id = auth.uid()' IN v_offer) > position('FOR UPDATE' IN v_offer) THEN
    RAISE EXCEPTION 'Quote offer must scope provider before lock';
  END IF;
  IF position('customer_user_id = v_actor' IN v_decide) = 0
     OR position('customer_user_id = v_actor' IN v_decide) > position('FOR UPDATE' IN v_decide) THEN
    RAISE EXCEPTION 'Deliverable decision must scope customer before lock';
  END IF;
  IF position('professional_provider_user_id_snapshot = v_actor' IN v_submit) = 0
     OR position('professional_provider_user_id_snapshot = v_actor' IN v_submit) > position('FOR UPDATE' IN v_submit) THEN
    RAISE EXCEPTION 'Deliverable submission must scope provider before lock';
  END IF;
END;
$$;

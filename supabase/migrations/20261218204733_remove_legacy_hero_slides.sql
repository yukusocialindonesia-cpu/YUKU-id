DO $$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef('public.purge_customer_talent_account(uuid,uuid)'::regprocedure)
  INTO v_definition;
  v_updated := replace(v_definition, chr(39) || 'hero_slides' || chr(39) || ',', '');
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'hero_slides reference not found; aborting.';
  END IF;
  EXECUTE v_updated;
END;
$$;

DROP TABLE public.hero_slides;
DROP FUNCTION IF EXISTS public.set_hero_slides_updated_at();

DO $migration$
DECLARE
  v_definition text;
  v_old text := 'and c.confdeltype in (''a'', ''r'')';
  v_new text := 'and c.confdeltype in (''a'', ''r'', ''c'')';
BEGIN
  SELECT pg_get_functiondef('public.purge_bulk_customer_talent_accounts(uuid,uuid[])'::regprocedure)
    INTO v_definition;
  IF position(v_old in v_definition) = 0 THEN
    RAISE EXCEPTION 'Expected FK filter not found; migration aborted.';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END
$migration$;

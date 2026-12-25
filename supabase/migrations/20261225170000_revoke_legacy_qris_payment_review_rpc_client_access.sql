-- Keep legacy QRIS review entry points unavailable to browser clients.
-- The newer five-argument implementation replaces the four-argument overload,
-- so revoke the legacy signature only when it still exists.
DO $migration$
DECLARE
  v_legacy regprocedure := to_regprocedure('public.admin_review_qris_payment(uuid,boolean,text,text)');
  v_finance regprocedure := to_regprocedure('public.admin_review_qris_payment_finance(uuid,boolean,text,text,text)');
BEGIN
  IF v_legacy IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.admin_review_qris_payment(uuid, boolean, text, text) FROM PUBLIC, anon, authenticated';
    IF has_function_privilege('anon', v_legacy, 'EXECUTE')
       OR has_function_privilege('authenticated', v_legacy, 'EXECUTE') THEN
      RAISE EXCEPTION 'Legacy QRIS review RPC remains executable by browser roles';
    END IF;
  END IF;

  IF v_finance IS NULL THEN
    RAISE EXCEPTION 'Supported Finance QRIS review RPC is missing';
  END IF;
  IF has_function_privilege('anon', v_finance, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_finance, 'EXECUTE') THEN
    RAISE EXCEPTION 'Finance QRIS RPC grants are not correctly restricted';
  END IF;
END;
$migration$;

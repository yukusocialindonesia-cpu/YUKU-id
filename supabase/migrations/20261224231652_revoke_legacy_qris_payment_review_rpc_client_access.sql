-- The historical four-argument implementation may have been replaced by the
-- five-argument Finance-gated implementation before a clean timestamped replay.
-- Revoke the legacy signature only when it exists; never weaken the Finance
-- wrapper requirement.
DO $verify$
DECLARE
  v_legacy regprocedure := to_regprocedure('public.admin_review_qris_payment(uuid,boolean,text,text)');
  v_finance regprocedure := to_regprocedure('public.admin_review_qris_payment_finance(uuid,boolean,text,text,text)');
BEGIN
  IF v_legacy IS NOT NULL THEN
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_legacy);
    IF has_function_privilege('anon', v_legacy, 'EXECUTE') THEN
      RAISE EXCEPTION 'Legacy QRIS review RPC remains executable by anon';
    END IF;
    IF has_function_privilege('authenticated', v_legacy, 'EXECUTE') THEN
      RAISE EXCEPTION 'Legacy QRIS review RPC remains executable by authenticated';
    END IF;
  END IF;

  IF v_finance IS NULL THEN
    RAISE EXCEPTION 'Supported Finance QRIS RPC is missing';
  END IF;
  IF NOT has_function_privilege('authenticated', v_finance, 'EXECUTE') THEN
    RAISE EXCEPTION 'Supported Finance QRIS RPC lost authenticated execution';
  END IF;
END;
$verify$;

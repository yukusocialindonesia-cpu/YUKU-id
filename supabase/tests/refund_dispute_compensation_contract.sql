DO $$
DECLARE
  fn text := pg_get_functiondef('public.admin_resolve_customer_cancellation_case_legacy(uuid,text,text,text,timestamp with time zone)'::regprocedure);
BEGIN
  IF position('p_decision = ''compensate_talent''' in fn)=0
     OR position('public.reports_complaints' in fn)=0
     OR position('Kompensasi Talent ditahan: masih ada laporan insiden aktif' in fn)=0
     OR position('investigating' in fn)=0 THEN
    RAISE EXCEPTION 'Talent compensation is not blocked by active incident reports';
  END IF;
  IF has_function_privilege('anon','public.admin_resolve_customer_cancellation_case_legacy(uuid,text,text,text,timestamp with time zone)','EXECUTE')
     OR has_function_privilege('authenticated','public.admin_resolve_customer_cancellation_case_legacy(uuid,text,text,text,timestamp with time zone)','EXECUTE') THEN
    RAISE EXCEPTION 'Legacy cancellation resolver must remain inaccessible directly';
  END IF;
END;
$$;
SELECT 'refund_dispute_compensation_contract: PASS' AS result;

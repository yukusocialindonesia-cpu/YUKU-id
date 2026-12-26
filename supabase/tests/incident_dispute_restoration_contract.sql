DO $$
DECLARE
  fn text := pg_get_functiondef('public.admin_resolve_report(uuid,public.report_status_type,text,boolean)'::regprocedure);
BEGIN
  IF position('p_new_status IN' in fn)=0
     OR position('investigating' in fn)=0
     OR position('public.talent_earnings' in fn)=0
     OR position('public.referral_rewards' in fn)=0 THEN
    RAISE EXCEPTION 'Active report status does not freeze all related ledgers';
  END IF;
  IF position('ELSIF NOT EXISTS' in fn)=0
     OR position('status_before_dispute = NULL' in fn)=0 THEN
    RAISE EXCEPTION 'Final report closure does not restore saved states';
  END IF;
  IF NOT has_function_privilege('authenticated','public.admin_resolve_report(uuid,public.report_status_type,text,boolean)','EXECUTE')
     OR has_function_privilege('anon','public.admin_resolve_report(uuid,public.report_status_type,text,boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'Report moderation RPC grants are incorrect';
  END IF;
END;
$$;
SELECT 'incident_dispute_restoration_contract: PASS' AS result;

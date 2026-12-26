DO $$
DECLARE
  hold_def text := pg_get_functiondef('public.hold_booking_when_reported()'::regprocedure);
  payout_def text := pg_get_functiondef('public.guard_payout_request_against_active_booking_disputes()'::regprocedure);
BEGIN
  IF position('public.talent_earnings' in hold_def)=0
     OR position('disputed_hold' in hold_def)=0
     OR position('status_before_dispute' in hold_def)=0 THEN
    RAISE EXCEPTION 'Incident report does not freeze Talent earnings safely';
  END IF;
  IF position('public.referral_rewards' in hold_def)=0 THEN
    RAISE EXCEPTION 'Incident report does not freeze credited referral rewards';
  END IF;
  IF position('reports_complaints' in payout_def)=0
     OR position('FOR UPDATE' in payout_def)=0 THEN
    RAISE EXCEPTION 'Payout progression is not serialized/guarded against active reports';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t
    JOIN pg_class c ON c.oid=t.tgrelid
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='payout_requests'
      AND t.tgname='trg_guard_payout_request_active_disputes'
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Payout dispute guard trigger is missing';
  END IF;
  IF has_function_privilege('anon','public.guard_payout_request_against_active_booking_disputes()','EXECUTE') THEN
    RAISE EXCEPTION 'Anon can execute internal payout dispute guard';
  END IF;
END;
$$;
SELECT 'incident_dispute_escrow_payout_contract: PASS' AS result;

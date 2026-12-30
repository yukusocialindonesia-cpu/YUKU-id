-- Final forward hardening for payout_requests client INSERT access.
-- Earlier migrations may recreate legacy or differently named INSERT/ALL policies.
-- Keep payout creation behind the validated SECURITY DEFINER RPC; service_role
-- remains able to perform trusted server-side operations (RLS bypass).
BEGIN;

REVOKE INSERT ON TABLE public.payout_requests FROM PUBLIC, anon, authenticated;

REVOKE INSERT (
  payout_number,
  talent_id,
  amount,
  bank_name,
  bank_account_number,
  bank_account_holder_name,
  payout_provider,
  payout_status
) ON TABLE public.payout_requests FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_policy record;
  v_role text;
  v_client_applicable boolean;
BEGIN
  FOR v_policy IN
    SELECT schemaname, tablename, policyname, cmd, roles
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'payout_requests'
      AND cmd IN ('INSERT', 'ALL')
  LOOP
    v_client_applicable := false;
    FOREACH v_role IN ARRAY v_policy.roles LOOP
      IF v_role IN ('public', 'anon', 'authenticated') THEN
        v_client_applicable := true;
        EXIT;
      END IF;
    END LOOP;

    IF v_client_applicable THEN
      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON %I.%I',
        v_policy.policyname,
        v_policy.schemaname,
        v_policy.tablename
      );
    END IF;
  END LOOP;
END;
$$;

COMMIT;

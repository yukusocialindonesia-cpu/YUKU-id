-- Final forward hardening for payout_requests client INSERT access.
-- Earlier migrations may recreate legacy or differently named permissive INSERT/ALL policies.
-- Preserve restrictive account-status guards: they narrow access and do not grant INSERT.
-- Keep payout creation behind the validated SECURITY DEFINER RPC; service_role
-- remains able to perform trusted server-side operations (RLS bypass).
BEGIN;

REVOKE INSERT ON TABLE public.payout_requests FROM PUBLIC, anon, authenticated;

-- Remove any legacy column-level INSERT grants, including columns added
-- after the original hardening migration. Table-level REVOKE alone does not
-- remove independently granted column privileges.
DO $$
DECLARE
  v_column record;
BEGIN
  FOR v_column IN
    SELECT a.attname
    FROM pg_attribute a
    WHERE a.attrelid = 'public.payout_requests'::regclass
      AND a.attnum > 0
      AND NOT a.attisdropped
  LOOP
    EXECUTE format(
      'REVOKE INSERT (%I) ON TABLE public.payout_requests FROM PUBLIC, anon, authenticated',
      v_column.attname
    );
  END LOOP;
END;
$$;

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
      AND permissive = 'PERMISSIVE'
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

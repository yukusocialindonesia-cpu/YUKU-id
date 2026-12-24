-- This timestamped duplicate follows 20261218113437, which already performs
-- the refund-method wrapper migration. Do not rename/recreate it a second time.
DO $assert$
BEGIN
  IF to_regprocedure('public.admin_resolve_customer_cancellation_case_legacy(uuid,text,text,text,timestamp with time zone)') IS NULL
     OR to_regprocedure('public.admin_resolve_customer_cancellation_case(uuid,text,text,text,timestamp with time zone,text)') IS NULL THEN
    RAISE EXCEPTION 'Expected refund-method migration state is missing; refusing to continue.';
  END IF;
END;
$assert$;

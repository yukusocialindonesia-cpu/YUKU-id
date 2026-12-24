-- Professional refund records remain fail-closed until their own lifecycle is released.
DO $$
DECLARE
  v_definition text;
  v_trigger_count integer;
BEGIN
  IF to_regprocedure('public.guard_activity_only_refund_path()') IS NULL THEN
    RAISE EXCEPTION 'Activity-only refund guard function is missing.';
  END IF;

  SELECT pg_get_functiondef('public.guard_activity_only_refund_path()'::regprocedure)
    INTO v_definition;

  IF position('SECURITY DEFINER' IN upper(v_definition)) = 0
     OR position('search_path' IN lower(v_definition)) = 0
     OR position('NEW.booking_id' IN v_definition) = 0
     OR position('OLD.booking_id' IN v_definition) = 0
     OR position('booking_kind' IN v_definition) = 0
     OR position('activity' IN v_definition) = 0
     OR position('Jalur refund Jasa Profesional belum tersedia' IN v_definition) = 0
     OR position('Permit cleanup of an orphaned refund row on DELETE' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Refund guard is missing its secure context or booking-kind checks.';
  END IF;

  IF has_function_privilege('anon', 'public.guard_activity_only_refund_path()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.guard_activity_only_refund_path()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Browser roles must not execute the refund trigger function directly.';
  END IF;

  SELECT count(*)::integer
    INTO v_trigger_count
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.refunds'::regclass
    AND t.tgname = 'trg_guard_activity_only_refund_rows'
    AND NOT t.tgisinternal
    AND t.tgenabled <> 'D'
    AND position('INSERT' IN upper(pg_get_triggerdef(t.oid))) > 0
    AND position('UPDATE' IN upper(pg_get_triggerdef(t.oid))) > 0
    AND position('DELETE' IN upper(pg_get_triggerdef(t.oid))) > 0
    AND t.tgfoid = 'public.guard_activity_only_refund_path()'::regprocedure;

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Expected one enabled INSERT/UPDATE/DELETE guard on public.refunds.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.refunds r
    JOIN public.bookings b ON b.id = r.booking_id
    WHERE b.booking_kind IS DISTINCT FROM 'activity'
  ) THEN
    RAISE EXCEPTION 'Unexpected Professional refund rows exist while Professional refunds are disabled.';
  END IF;
END;
$$;

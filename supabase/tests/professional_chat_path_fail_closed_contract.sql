-- Professional booking messages remain disabled until dedicated chat lifecycle is released.
DO $$
DECLARE
  v_definition text;
  v_trigger_count integer;
  v_policy_count integer;
  v_policy_details text;
BEGIN
  IF to_regprocedure('public.guard_activity_only_booking_message_path()') IS NULL THEN
    RAISE EXCEPTION 'Activity-only booking message guard function is missing.';
  END IF;

  SELECT pg_get_functiondef('public.guard_activity_only_booking_message_path()'::regprocedure)
    INTO v_definition;

  IF position('SECURITY DEFINER' IN upper(v_definition)) = 0
     OR position('search_path' IN lower(v_definition)) = 0
     OR position('NEW.booking_id' IN v_definition) = 0
     OR position('OLD.booking_id' IN v_definition) = 0
     OR position('booking_kind' IN v_definition) = 0
     OR position('activity' IN lower(v_definition)) = 0
     OR position('jalur chat jasa profesional belum tersedia' IN lower(v_definition)) = 0 THEN
    RAISE EXCEPTION 'Booking message guard is missing secure context or booking-kind checks.';
  END IF;

  IF has_function_privilege('anon', 'public.guard_activity_only_booking_message_path()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.guard_activity_only_booking_message_path()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Browser roles must not execute the booking message trigger function directly.';
  END IF;

  SELECT count(*)::integer
    INTO v_trigger_count
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.booking_messages'::regclass
    AND t.tgname = 'trg_guard_activity_only_booking_message_rows'
    AND NOT t.tgisinternal
    AND t.tgenabled <> 'D'
    AND t.tgfoid = 'public.guard_activity_only_booking_message_path()'::regprocedure;

  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'Expected one enabled booking message DML guard.';
  END IF;

  SELECT count(*)::integer,
         string_agg(
           format('%s [%s] qual=%s check=%s', p.policyname, p.cmd,
             coalesce(p.qual, '<null>'), coalesce(p.with_check, '<null>')),
           E'\n' ORDER BY p.policyname
         )
    INTO v_policy_count, v_policy_details
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename = 'booking_messages'
    AND p.policyname IN (
      'booking_messages_select_participants',
      'booking_messages_insert_participants',
      'booking_messages_update_read_recipient'
    )
    AND position('booking_kind' IN lower(coalesce(p.qual, '') || coalesce(p.with_check, ''))) > 0
    AND position('activity' IN lower(coalesce(p.qual, '') || coalesce(p.with_check, ''))) > 0;

  IF v_policy_count <> 3 THEN
    RAISE EXCEPTION 'All three participant chat policies must scope access to Activity bookings (found %). Matching policies: %. Actual named policies: %.',
      v_policy_count, coalesce(v_policy_details, '<none>'),
      (SELECT string_agg(format('%s [%s]', p.policyname, p.cmd), ', ' ORDER BY p.policyname)
       FROM pg_policies p
       WHERE p.schemaname = 'public' AND p.tablename = 'booking_messages'
         AND p.policyname IN (
           'booking_messages_select_participants',
           'booking_messages_insert_participants',
           'booking_messages_update_read_recipient'
         ));
  END IF;

  -- UPDATE has both USING and WITH CHECK; both must retain the Activity boundary.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies p
    WHERE p.schemaname = 'public'
      AND p.tablename = 'booking_messages'
      AND p.policyname = 'booking_messages_update_read_recipient'
      AND position('booking_kind' IN lower(coalesce(p.qual, ''))) > 0
      AND position('activity' IN lower(coalesce(p.qual, ''))) > 0
      AND position('booking_kind' IN lower(coalesce(p.with_check, ''))) > 0
      AND position('activity' IN lower(coalesce(p.with_check, ''))) > 0
  ) THEN
    RAISE EXCEPTION 'Booking message read-receipt UPDATE policy must scope both USING and WITH CHECK to Activity bookings.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.booking_messages m
    JOIN public.bookings b ON b.id = m.booking_id
    WHERE b.booking_kind IS DISTINCT FROM 'activity'
  ) THEN
    RAISE EXCEPTION 'Unexpected Professional booking messages exist while Professional chat is disabled.';
  END IF;
END;
$$;

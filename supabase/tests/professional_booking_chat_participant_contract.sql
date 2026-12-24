-- Verify Professional booking chat uses the existing immutable provider identity,
-- while preserving Activity participants, private attachment rules, and fail-closed checkout.
DO $test$
DECLARE
  v_policy text;
  v_function text;
  v_guard_count integer;
  v_bucket record;
BEGIN
  SELECT string_agg(coalesce(qual, '') || ' ' || coalesce(with_check, ''), ' ')
    INTO v_policy
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'booking_messages'
    AND policyname IN (
      'booking_messages_select_participants',
      'booking_messages_insert_participants',
      'booking_messages_update_read_recipient'
    );

  IF v_policy IS NULL
     OR position('professional_provider_user_id_snapshot' IN v_policy) = 0
     OR position('booking_kind' IN v_policy) = 0
     OR position('customer_id' IN v_policy) = 0
     OR position('talent_id' IN v_policy) = 0
     OR position('paid_held_in_escrow' IN v_policy) = 0 THEN
    RAISE EXCEPTION 'Chat RLS must authorize the immutable Professional provider snapshot and preserve Activity/status predicates.';
  END IF;

  SELECT pg_get_functiondef('public.guard_booking_message_update()'::regprocedure)
    INTO v_function;
  IF v_function IS NULL
     OR position('professional_provider_user_id_snapshot' IN v_function) = 0
     OR position('booking_kind' IN v_function) = 0
     OR position('OLD.is_read' IN v_function) = 0
     OR position('activity' IN v_function) = 0
     OR position('customer_id' IN v_function) = 0
     OR position('talent_id' IN v_function) = 0 THEN
    RAISE EXCEPTION 'Read-receipt trigger must authorize the immutable Professional provider and preserve Activity Customer/Talent participants without allowing message edits.';
  END IF;

  SELECT string_agg(coalesce(qual, '') || ' ' || coalesce(with_check, ''), ' ')
    INTO v_policy
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname IN (
      'booking_chat_attachments_participant_read',
      'booking_chat_attachments_participant_upload',
      'booking_chat_attachments_sender_delete'
    );

  IF v_policy IS NULL
     OR position('professional_provider_user_id_snapshot' IN v_policy) = 0
     OR position('booking_kind' IN v_policy) = 0
     OR position('storage.foldername' IN v_policy) = 0
     OR position('customer_id' IN v_policy) = 0
     OR position('talent_id' IN v_policy) = 0 THEN
    RAISE EXCEPTION 'Private chat attachment policies must authorize Professional provider snapshot and preserve booking/sender folder scoping.';
  END IF;

  SELECT public, file_size_limit, allowed_mime_types
    INTO v_bucket
  FROM storage.buckets
  WHERE id = 'booking-chat-attachments';

  IF NOT FOUND
     OR v_bucket.public IS DISTINCT FROM FALSE
     OR v_bucket.file_size_limit IS DISTINCT FROM 5242880
     OR NOT (v_bucket.allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp']::text[]) THEN
    RAISE EXCEPTION 'Booking chat attachment bucket must remain private, 5 MB, and image MIME restricted.';
  END IF;

  SELECT pg_get_functiondef('public.notify_on_booking_message_insert()'::regprocedure)
    INTO v_function;

  IF v_function IS NULL THEN
    RAISE EXCEPTION 'Booking chat notification function is missing.';
  END IF;
  IF lower(v_function) NOT LIKE '%professional_provider_user_id_snapshot%' THEN
    RAISE EXCEPTION 'Booking chat notification function does not resolve the immutable Professional provider snapshot.';
  END IF;
  IF lower(v_function) NOT LIKE '%/dashboard-jasa-profesional%' THEN
    RAISE EXCEPTION 'Booking chat notification function is missing the Professional provider dashboard route.';
  END IF;
  IF lower(v_function) NOT LIKE '%/dashboard-talent%' THEN
    RAISE EXCEPTION 'Booking chat notification function is missing the Activity Talent dashboard route.';
  END IF;
  IF lower(v_function) NOT LIKE '%create_in_app_notification%' THEN
    RAISE EXCEPTION 'Booking chat notification function no longer calls the generic notification service.';
  END IF;
  IF v_function ~* 'NEW[[:space:]]*\.[[:space:]]*message([^[:alnum:]_]|$)' THEN
    RAISE EXCEPTION 'Booking chat notification function must never read or copy the private message body.';
  END IF;

  IF obj_description('public.notify_on_booking_message_insert()'::regprocedure, 'pg_proc')
       NOT ILIKE '%private message content is never copied%' THEN
    RAISE EXCEPTION 'Chat notification function must document that private message content is not copied.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.booking_messages'::regclass
      AND tgname = 'trg_notify_booking_message_insert'
      AND tgenabled <> 'D'
  ) THEN
    RAISE EXCEPTION 'Booking chat notification trigger must remain attached and enabled.';
  END IF;

  SELECT count(*) INTO v_guard_count
  FROM pg_trigger
  WHERE tgrelid = 'public.bookings'::regclass
    AND tgname = 'trg_guard_professional_booking_creation_disabled'
    AND tgenabled <> 'D';

  IF v_guard_count <> 1 THEN
    RAISE EXCEPTION 'Professional booking creation must remain fail-closed after chat preparation.';
  END IF;
END;
$test$;

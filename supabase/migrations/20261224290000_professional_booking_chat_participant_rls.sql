-- Extend booking chat authorization to the immutable Professional provider identity.
-- Activity participant predicates and chat lifecycle states remain unchanged.
-- Professional booking creation/payment remain fail-closed until the full lifecycle ships.

BEGIN;

DROP POLICY IF EXISTS booking_messages_select_participants ON public.booking_messages;
CREATE POLICY booking_messages_select_participants
ON public.booking_messages
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = booking_messages.booking_id
      AND (
        (b.booking_kind = 'activity'
          AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid())))
        OR
        (b.booking_kind = 'professional_service'
          AND (b.customer_id = (SELECT auth.uid())
            OR b.professional_provider_user_id_snapshot = (SELECT auth.uid())))
      )
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress',
        'completed',
        'disputed_hold'
      )
  )
);

DROP POLICY IF EXISTS booking_messages_insert_participants ON public.booking_messages;
CREATE POLICY booking_messages_insert_participants
ON public.booking_messages
FOR INSERT
TO authenticated
WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = booking_messages.booking_id
      AND (
        (b.booking_kind = 'activity'
          AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid())))
        OR
        (b.booking_kind = 'professional_service'
          AND (b.customer_id = (SELECT auth.uid())
            OR b.professional_provider_user_id_snapshot = (SELECT auth.uid())))
      )
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress'
      )
  )
);

DROP POLICY IF EXISTS booking_messages_update_read_recipient ON public.booking_messages;
CREATE POLICY booking_messages_update_read_recipient
ON public.booking_messages
FOR UPDATE
TO authenticated
USING (
  sender_id <> (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = booking_messages.booking_id
      AND (
        (b.booking_kind = 'activity'
          AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid())))
        OR
        (b.booking_kind = 'professional_service'
          AND (b.customer_id = (SELECT auth.uid())
            OR b.professional_provider_user_id_snapshot = (SELECT auth.uid())))
      )
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress',
        'completed',
        'disputed_hold'
      )
  )
)
WITH CHECK (
  sender_id <> (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = booking_messages.booking_id
      AND (
        (b.booking_kind = 'activity'
          AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid())))
        OR
        (b.booking_kind = 'professional_service'
          AND (b.customer_id = (SELECT auth.uid())
            OR b.professional_provider_user_id_snapshot = (SELECT auth.uid())))
      )
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress',
        'completed',
        'disputed_hold'
      )
  )
);

-- Keep the read-receipt integrity trigger aligned with the kind-aware RLS policy.
-- Only the actual Customer or immutable Professional provider may mark a received
-- message as read; legacy Activity Customer/Talent behavior remains unchanged.
CREATE OR REPLACE FUNCTION public.guard_booking_message_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $professional_guard$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.booking_id IS DISTINCT FROM OLD.booking_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Isi dan identitas pesan tidak dapat diubah.';
  END IF;

  IF OLD.is_read IS TRUE OR NEW.is_read IS NOT TRUE THEN
    RAISE EXCEPTION 'Status pesan hanya boleh berubah satu kali dari belum dibaca menjadi dibaca.';
  END IF;

  IF auth.uid() IS NULL OR OLD.sender_id = auth.uid() THEN
    RAISE EXCEPTION 'Hanya penerima pesan yang dapat menandai pesan sebagai dibaca.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id = OLD.booking_id
      AND (
        (b.booking_kind = 'activity'
          AND (b.customer_id = auth.uid() OR b.talent_id = auth.uid()))
        OR
        (b.booking_kind = 'professional_service'
          AND (b.customer_id = auth.uid()
            OR b.professional_provider_user_id_snapshot = auth.uid()))
      )
  ) THEN
    RAISE EXCEPTION 'Anda bukan peserta booking ini.';
  END IF;

  RETURN NEW;
END;
$professional_guard$;

DROP POLICY IF EXISTS booking_chat_attachments_participant_read ON storage.objects;
CREATE POLICY booking_chat_attachments_participant_read
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'booking-chat-attachments'
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id::text = (storage.foldername(name))[1]
      AND (
        (b.booking_kind = 'activity'
          AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid())))
        OR
        (b.booking_kind = 'professional_service'
          AND (b.customer_id = (SELECT auth.uid())
            OR b.professional_provider_user_id_snapshot = (SELECT auth.uid())))
      )
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress',
        'completed',
        'disputed_hold'
      )
  )
);

DROP POLICY IF EXISTS booking_chat_attachments_participant_upload ON storage.objects;
CREATE POLICY booking_chat_attachments_participant_upload
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'booking-chat-attachments'
  AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id::text = (storage.foldername(name))[1]
      AND (
        (b.booking_kind = 'activity'
          AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid())))
        OR
        (b.booking_kind = 'professional_service'
          AND (b.customer_id = (SELECT auth.uid())
            OR b.professional_provider_user_id_snapshot = (SELECT auth.uid())))
      )
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress'
      )
  )
);

DROP POLICY IF EXISTS booking_chat_attachments_sender_delete ON storage.objects;
CREATE POLICY booking_chat_attachments_sender_delete
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'booking-chat-attachments'
  AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
  AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id::text = (storage.foldername(name))[1]
      AND (
        (b.booking_kind = 'activity'
          AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid())))
        OR
        (b.booking_kind = 'professional_service'
          AND (b.customer_id = (SELECT auth.uid())
            OR b.professional_provider_user_id_snapshot = (SELECT auth.uid())))
      )
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress'
      )
  )
);

CREATE OR REPLACE FUNCTION public.notify_on_booking_message_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking_kind TEXT;
  v_customer_id UUID;
  v_talent_id UUID;
  v_professional_provider_id UUID;
  v_booking_code VARCHAR;
  v_recipient_id UUID;
  v_route TEXT;
BEGIN
  SELECT b.booking_kind, b.customer_id, b.talent_id,
         b.professional_provider_user_id_snapshot, b.booking_code
    INTO v_booking_kind, v_customer_id, v_talent_id,
         v_professional_provider_id, v_booking_code
  FROM public.bookings AS b
  WHERE b.id = NEW.booking_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF v_booking_kind = 'professional_service' THEN
    IF NEW.sender_id = v_customer_id THEN
      v_recipient_id := v_professional_provider_id;
      v_route := '/dashboard-jasa-profesional';
    ELSIF NEW.sender_id = v_professional_provider_id THEN
      v_recipient_id := v_customer_id;
      v_route := '/riwayat-booking';
    ELSE
      RETURN NEW;
    END IF;
  ELSE
    IF NEW.sender_id = v_customer_id THEN
      v_recipient_id := v_talent_id;
      v_route := '/dashboard-talent';
    ELSIF NEW.sender_id = v_talent_id THEN
      v_recipient_id := v_customer_id;
      v_route := '/riwayat-booking';
    ELSE
      RETURN NEW;
    END IF;
  END IF;

  IF v_recipient_id IS NULL OR v_recipient_id = NEW.sender_id THEN
    RETURN NEW;
  END IF;

  PERFORM public.create_in_app_notification(
    v_recipient_id,
    'Pesan Chat Baru',
    'Anda menerima pesan baru pada booking ' || v_booking_code || '. Buka YUKU untuk membaca percakapan.',
    'booking_update'::public.notification_type,
    jsonb_build_object(
      'booking_id', NEW.booking_id,
      'booking_code', v_booking_code,
      'message_id', NEW.id,
      'route', v_route
    )
  );

  RETURN NEW;
END;
$$;

COMMENT ON POLICY booking_messages_select_participants ON public.booking_messages IS
  'Only active booking participants can read private message bodies. Professional provider identity is read from the immutable provider snapshot.';
COMMENT ON FUNCTION public.notify_on_booking_message_insert() IS
  'Creates generic chat notifications for Activity and Professional booking participants; private message content is never copied into notification or push text.';

COMMIT;

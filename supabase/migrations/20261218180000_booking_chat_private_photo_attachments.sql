-- Private photo attachments for Customer <-> Talent booking chat.
-- The bucket is private; access is limited to participants of the booking.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'booking-chat-attachments',
  'booking-chat-attachments',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  name = EXCLUDED.name,
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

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
      AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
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
      AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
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
      AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
      AND b.status IN (
        'paid_held_in_escrow',
        'confirmed_by_talent',
        'in_progress'
      )
  )
);

-- Legacy numbered migration 37 runs after timestamped migrations during a
-- clean replay and overwrites this policy. Reassert the Activity-only boundary
-- last so the UPDATE/read-receipt path cannot be used for Professional bookings.
BEGIN;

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
      AND b.booking_kind = 'activity'
      AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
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
      AND b.booking_kind = 'activity'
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

COMMIT;

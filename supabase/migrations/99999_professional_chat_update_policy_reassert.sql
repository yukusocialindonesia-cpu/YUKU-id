-- Legacy numbered migration 37 runs after timestamped migrations during a
-- clean replay and overwrites this policy. Reassert the Activity-only boundary
-- last while preserving the original participant/read-recipient semantics.
BEGIN;

ALTER POLICY booking_messages_update_read_recipient ON public.booking_messages
  USING (
    sender_id <> (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_messages.booking_id
        AND b.booking_kind = 'activity'
        AND (b.customer_id = (SELECT auth.uid()) OR b.talent_id = (SELECT auth.uid()))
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
    )
  );

COMMIT;

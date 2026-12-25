begin;
alter policy booking_messages_insert_participants on public.booking_messages
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1 from public.bookings b
    where b.id = booking_messages.booking_id
      and b.booking_kind = 'activity'
      and (b.customer_id = (select auth.uid()) or b.talent_id = (select auth.uid()))
      and b.status in ('paid_held_in_escrow','confirmed_by_talent','in_progress')
  )
);
alter policy booking_messages_select_participants on public.booking_messages
using (
  exists (
    select 1 from public.bookings b
    where b.id = booking_messages.booking_id
      and b.booking_kind = 'activity'
      and (b.customer_id = (select auth.uid()) or b.talent_id = (select auth.uid()))
      and b.status in ('paid_held_in_escrow','confirmed_by_talent','in_progress','completed','disputed_hold')
  )
);
commit;
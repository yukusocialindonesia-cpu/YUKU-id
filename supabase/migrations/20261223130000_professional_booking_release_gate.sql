-- Explicit release gate: Professional Services bookings are not yet
-- compatible with the production payment, dispute, escrow and refund consumers.
-- This guard prevents accidental direct inserts/updates from opening checkout.
-- Remove only in the same release that deploys the complete provider-aware flow.

create or replace function public.prevent_unreleased_professional_booking()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if NEW.booking_kind = 'professional_service' then
    raise exception using
      errcode = '55000',
      message = 'Booking Jasa Profesional belum dibuka. Alur pembayaran, escrow, laporan, refund, dan pencairan masih dalam tahap validasi.';
  end if;

  return NEW;
end;
$function$;

revoke all on function public.prevent_unreleased_professional_booking() from public, anon, authenticated;

drop trigger if exists trg_prevent_unreleased_professional_booking on public.bookings;
create trigger trg_prevent_unreleased_professional_booking
before insert or update on public.bookings
for each row
execute function public.prevent_unreleased_professional_booking();

comment on function public.prevent_unreleased_professional_booking() is
  'Temporary release gate. Blocks Professional Services booking rows until payment, escrow, dispute, refund and payout consumers are provider-aware.';

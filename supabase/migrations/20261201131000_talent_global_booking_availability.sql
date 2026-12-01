-- Global Talent availability control: Talent can pause new bookings without
-- deleting approved services or changing their schedules.
alter table public.talent_profiles
  add column if not exists is_accepting_bookings boolean not null default true;

create or replace function public.set_my_talent_booking_availability(p_is_available boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.talent_profiles
  set is_accepting_bookings = p_is_available,
      updated_at = now()
  where id = auth.uid()
    and is_approved = true;
  if not found then
    raise exception 'Profil Talent tidak ditemukan atau belum disetujui.';
  end if;
  return p_is_available;
end;
$$;

revoke all on function public.set_my_talent_booking_availability(boolean) from public, anon;
grant execute on function public.set_my_talent_booking_availability(boolean) to authenticated;

create or replace function private.guard_booking_talent_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.talent_profiles tp
    where tp.id = new.talent_id
      and tp.is_approved = true
      and tp.is_accepting_bookings = true
  ) then
    raise exception 'Talent sedang tidak menerima booking.';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_booking_talent_availability() from public, anon, authenticated;
drop trigger if exists trg_guard_booking_talent_availability on public.bookings;
create trigger trg_guard_booking_talent_availability
before insert on public.bookings
for each row execute function private.guard_booking_talent_availability();

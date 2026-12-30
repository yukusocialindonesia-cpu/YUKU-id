-- YUKU-SEC-004: prevent authenticated readers from selecting private Talent fields.
-- RLS remains responsible for row visibility; column grants define the readable shape.
begin;

revoke select on table public.talent_profiles from public, authenticated;

grant select (
  id,
  display_name,
  avatar_url,
  city,
  gender,
  headline,
  bio,
  hourly_rate,
  minimum_booking_hours,
  service_mode,
  rating_average,
  review_count,
  completed_hours,
  languages,
  interests,
  is_approved,
  is_accepting_bookings,
  created_at
)
on table public.talent_profiles
to authenticated;

-- Referral codes are returned only for auth.uid() by the owner-scoped RPC below.
create or replace function public.get_my_talent_referral_code()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_referral_code text;
begin
  if v_user_id is null then
    raise exception 'Autentikasi diperlukan.';
  end if;

  select tp.referral_code::text
    into v_referral_code
  from public.talent_profiles tp
  where tp.id = v_user_id;

  return v_referral_code;
end;
$function$;

revoke all on function public.get_my_talent_referral_code() from public, anon, authenticated;
grant execute on function public.get_my_talent_referral_code() to authenticated;

commit;

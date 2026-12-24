-- Restrict anonymous access to public Talent presentation fields only.
-- Public review display is served through a safe RPC so raw booking/customer UUIDs
-- are not exposed through the anonymous Data API.
begin;

revoke select on table public.talent_profiles from public, anon;
revoke select (online_chat_rate, referral_code, updated_at)
  on table public.talent_profiles
  from public, anon;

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
to anon;

-- Do not let anonymous clients read raw review rows or their internal IDs.
revoke select on table public.reviews from public, anon;
revoke select (booking_id, customer_id)
  on table public.reviews
  from public, anon;

create or replace function public.get_public_talent_reviews(p_talent_id uuid)
returns table (
  id uuid,
  rating integer,
  review_text text,
  created_at timestamptz,
  reviewer_name text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    r.id,
    r.rating,
    r.review_text,
    r.created_at,
    coalesce(nullif(btrim(cp.display_name), ''), 'Customer YUKU')::text
  from public.reviews r
  left join public.customer_profiles cp
    on cp.id = r.customer_id
  where r.talent_id = p_talent_id
    and r.is_visible is true
    and private.is_talent_profile_publicly_visible(p_talent_id)
    and exists (
      select 1
      from public.talent_services ts
      where ts.talent_id = p_talent_id
        and ts.approval_status = 'approved'
        and ts.is_active is true
    )
  order by r.created_at desc;
$function$;

revoke all on function public.get_public_talent_reviews(uuid)
  from public, anon, authenticated;
grant execute on function public.get_public_talent_reviews(uuid)
  to anon, authenticated;

commit;

-- Post-deploy checks (run as a database owner):
-- has_table_privilege('anon', 'public.talent_profiles', 'SELECT') = false
-- has_column_privilege('anon', 'public.talent_profiles', 'referral_code', 'SELECT') = false
-- has_column_privilege('anon', 'public.talent_profiles', 'online_chat_rate', 'SELECT') = false
-- has_table_privilege('anon', 'public.reviews', 'SELECT') = false
-- has_column_privilege('anon', 'public.reviews', 'customer_id', 'SELECT') = false
-- has_column_privilege('anon', 'public.reviews', 'booking_id', 'SELECT') = false
-- Public RPC returns only visible reviews for currently public Talent profiles.

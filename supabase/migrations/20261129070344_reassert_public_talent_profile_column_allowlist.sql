-- Reassert the public Talent profile column allowlist on Production.
-- Public discovery may read profile presentation and rate fields (rates are shown
-- on the opened profile), but must never enumerate referral_code or other private
-- profile fields through the anonymous API role.
revoke select on table public.talent_profiles from public, anon;
revoke select (referral_code) on table public.talent_profiles from public, anon;

grant select (
  id,
  display_name,
  avatar_url,
  city,
  gender,
  headline,
  bio,
  hourly_rate,
  online_chat_rate,
  service_mode,
  rating_average,
  review_count,
  completed_hours,
  languages,
  interests,
  is_approved,
  created_at
) on table public.talent_profiles to anon;

comment on column public.talent_profiles.referral_code is
  'Referral identifier; not selectable by anonymous public catalogue clients.';

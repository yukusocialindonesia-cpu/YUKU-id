create or replace function private.is_professional_talent_publicly_visible(p_talent_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    join public.user_identities ui on ui.id = u.id
    join public.professional_provider_profiles pp on pp.user_id = u.id
    where u.id = p_talent_id
      and u.account_status = 'active'::public.account_status_type
      and u.is_verified_18 is true
      and ui.ktp_verification_status = 'verified'::public.ktp_status_type
      and pp.is_profile_complete is true
      and pp.review_status = 'approved'
  );
$$;
revoke all on function private.is_professional_talent_publicly_visible(uuid) from public, anon, authenticated;
grant usage on schema private to anon, authenticated;
grant execute on function private.is_professional_talent_publicly_visible(uuid) to anon, authenticated;
comment on function private.is_professional_talent_publicly_visible(uuid) is
  'Public eligibility for independent Professional Provider profiles. Does not require users.role=talent or a talent_profiles row; requires active account, verified age/KTP, complete and approved Professional profile.';
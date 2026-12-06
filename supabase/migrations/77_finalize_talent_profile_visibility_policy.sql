-- Reapply the approved Talent profile visibility policies after legacy numbered
-- migrations (including 69_split_public_talent_profile_select_policy.sql).
-- The earlier timestamped migration is retained for history; this final migration
-- ensures later legacy policy snapshots cannot overwrite the intended gate.

create or replace function private.is_talent_profile_publicly_visible(p_talent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.users u
    join public.user_identities ui on ui.id = u.id
    join public.talent_profiles tp on tp.id = u.id
    where u.id = p_talent_id
      and u.role = 'talent'::public.user_role_type
      and u.account_status = 'active'::public.account_status_type
      and u.is_verified_18 is true
      and ui.ktp_verification_status = 'verified'::public.ktp_status_type
      and tp.is_approved is true
  );
$$;

revoke all on function private.is_talent_profile_publicly_visible(uuid)
  from public, anon, authenticated;
grant usage on schema private to anon, authenticated;
grant execute on function private.is_talent_profile_publicly_visible(uuid)
  to anon, authenticated;

drop policy if exists talent_profiles_select_public_anon
  on public.talent_profiles;
create policy talent_profiles_select_public_anon
  on public.talent_profiles
  for select to anon
  using (private.is_talent_profile_publicly_visible(id));

drop policy if exists talent_profiles_select_authenticated
  on public.talent_profiles;
create policy talent_profiles_select_authenticated
  on public.talent_profiles
  for select to authenticated
  using (
    (select auth.uid()) = id
    or has_admin_permission('talent'::text)
    or private.is_talent_profile_publicly_visible(id)
  );

comment on function private.is_talent_profile_publicly_visible(uuid) is
  'Public Talent profile discovery gate. Requires Talent role, active account, verified age and KTP, and approved profile; deliberately does not require an approved service listing.';

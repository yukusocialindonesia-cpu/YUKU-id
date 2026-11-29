-- Keep the recursion-breaking provider eligibility helper outside the exposed public API.
create or replace function private.professional_provider_has_public_listing(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.professional_talent_services pts
    join public.professional_provider_profiles p on p.user_id = pts.provider_id
    join public.users u on u.id = p.user_id
    join public.professional_service_subcategories sc on sc.id = pts.subcategory_id
    join public.professional_service_categories c on c.id = sc.category_id
    where pts.provider_id = p_user_id
      and pts.approval_status = 'approved'
      and pts.is_active = true
      and p.is_profile_complete = true
      and u.account_status::text = 'active'
      and sc.is_active = true
      and c.is_active = true
      and pts.delivery_modes <@ sc.delivery_modes
  );
$$;

revoke all on function private.professional_provider_has_public_listing(uuid)
  from public, anon, authenticated;
grant usage on schema private to anon, authenticated;
grant execute on function private.professional_provider_has_public_listing(uuid)
  to anon, authenticated;

drop policy if exists professional_provider_profiles_public_read
  on public.professional_provider_profiles;
create policy professional_provider_profiles_public_read
  on public.professional_provider_profiles
  for select to anon, authenticated
  using (private.professional_provider_has_public_listing(user_id));

drop policy if exists professional_talent_services_public_read
  on public.professional_talent_services;
create policy professional_talent_services_public_read
  on public.professional_talent_services
  for select to anon, authenticated
  using (
    approval_status = 'approved'
    and is_active = true
    and private.professional_provider_has_public_listing(provider_id)
    and exists (
      select 1
      from public.professional_service_subcategories sc
      join public.professional_service_categories c on c.id = sc.category_id
      where sc.id = professional_talent_services.subcategory_id
        and sc.is_active = true
        and c.is_active = true
        and professional_talent_services.delivery_modes <@ sc.delivery_modes
    )
  );

drop function if exists public.professional_provider_has_public_listing(uuid);
comment on function private.professional_provider_has_public_listing(uuid) is
  'RLS-safe eligibility check for independent Professional Services providers, kept outside the exposed public API schema.';

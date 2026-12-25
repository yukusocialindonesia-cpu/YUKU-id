-- Keep the private schema private while allowing RLS policies to evaluate
-- public talent visibility for anon and authenticated callers.
create or replace function public.is_talent_profile_publicly_visible(p_talent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_talent_profile_publicly_visible(p_talent_id);
$$;

create or replace function public.is_professional_talent_publicly_visible(p_talent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_professional_talent_publicly_visible(p_talent_id);
$$;

revoke all on function public.is_talent_profile_publicly_visible(uuid) from public;
revoke all on function public.is_professional_talent_publicly_visible(uuid) from public;
grant execute on function public.is_talent_profile_publicly_visible(uuid) to anon, authenticated;
grant execute on function public.is_professional_talent_publicly_visible(uuid) to anon, authenticated;

alter policy talent_profiles_select_public_anon on public.talent_profiles
using (
  public.is_talent_profile_publicly_visible(id)
  or (
    public.is_professional_talent_publicly_visible(id)
    and exists (
      select 1 from public.professional_talent_services pts
      where pts.provider_id = talent_profiles.id
        and pts.approval_status = 'approved'
        and pts.is_active = true
    )
  )
);

alter policy talent_profiles_select_authenticated on public.talent_profiles
using (
  public.is_talent_profile_publicly_visible(id)
  or (
    public.is_professional_talent_publicly_visible(id)
    and exists (
      select 1 from public.professional_talent_services pts
      where pts.provider_id = talent_profiles.id
        and pts.approval_status = 'approved'
        and pts.is_active = true
    )
  )
  or (select auth.uid()) = id
  or (select public.has_admin_permission('talent'))
  or (select public.is_super_admin())
);

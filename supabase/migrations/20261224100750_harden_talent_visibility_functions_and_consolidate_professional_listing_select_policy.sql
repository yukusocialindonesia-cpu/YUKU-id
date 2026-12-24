begin;

-- Keep both helpers callable only by the roles required by the existing
-- RLS/Storage policies. Their bodies already use an empty search_path.
revoke all on function public.can_read_talent_media_object(text) from public;
grant execute on function public.can_read_talent_media_object(text) to anon, authenticated;

revoke all on function public.is_talent_publicly_visible(uuid) from public;
grant execute on function public.is_talent_publicly_visible(uuid) to anon, authenticated, service_role;

-- Replace the three permissive SELECT policies with one equivalent policy.
-- Public approved listings remain visible; authenticated owners and authorized
-- admins retain their existing visibility.
drop policy if exists professional_talent_services_admin_read on public.professional_talent_services;
drop policy if exists professional_talent_services_owner_read on public.professional_talent_services;
drop policy if exists professional_talent_services_public_read on public.professional_talent_services;

create policy professional_talent_services_select
on public.professional_talent_services
for select
to anon, authenticated
using (
  (
    approval_status = 'approved'
    and is_active = true
    and private.professional_provider_has_public_listing(provider_id)
    and exists (
      select 1
      from public.professional_service_subcategories sc
      join public.professional_service_categories c
        on c.id = sc.category_id
      where sc.id = professional_talent_services.subcategory_id
        and sc.is_active = true
        and c.is_active = true
        and professional_talent_services.delivery_modes <@ sc.delivery_modes
    )
  )
  or (
    (select auth.uid()) is not null
    and (
      provider_id = (select auth.uid())
      or is_super_admin()
      or has_admin_permission('talent'::text)
    )
  )
);

commit;

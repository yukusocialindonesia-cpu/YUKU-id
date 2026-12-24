begin;

drop policy if exists professional_talent_services_admin_read on public.professional_talent_services;
drop policy if exists professional_talent_services_owner_read on public.professional_talent_services;
drop policy if exists professional_talent_services_public_read on public.professional_talent_services;

create policy professional_talent_services_public_read
on public.professional_talent_services
for select
to anon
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

create policy professional_talent_services_authenticated_read
on public.professional_talent_services
for select
to authenticated
using (
  (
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
  )
  or provider_id = (select auth.uid())
  or public.is_super_admin()
  or public.has_admin_permission('talent'::text)
);

commit;

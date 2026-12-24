begin;
drop policy if exists professional_talent_services_select on public.professional_talent_services;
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
      join public.professional_service_categories c on c.id = sc.category_id
      where sc.id = professional_talent_services.subcategory_id
        and sc.is_active = true
        and c.is_active = true
        and professional_talent_services.delivery_modes <@ sc.delivery_modes
    )
  )
  or
  case
    when (select auth.uid()) is null then false
    else (
      provider_id = (select auth.uid())
      or is_super_admin()
      or has_admin_permission('talent'::text)
    )
  end
);
commit;

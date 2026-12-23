-- Separate anonymous public catalog reads from authenticated admin checks.
-- The previous combined policies called has_admin_permission() for anon,
-- whose EXECUTE privilege is intentionally revoked for security.
-- This caused public Talent and Professional provider catalog queries to fail
-- with 42501 even when the rows were otherwise publicly visible.

begin;

drop policy if exists talent_services_select_scoped on public.talent_services;
drop policy if exists talent_services_select_public_anon on public.talent_services;
drop policy if exists talent_services_select_authenticated on public.talent_services;

create policy talent_services_select_public_anon
on public.talent_services
for select
to anon
using (
  approval_status = 'approved'
  and is_active is true
  and public.is_talent_publicly_visible(talent_id)
);

create policy talent_services_select_authenticated
on public.talent_services
for select
to authenticated
using (
  talent_id = (select auth.uid())
  or public.has_admin_permission('talent')
  or (
    approval_status = 'approved'
    and is_active is true
    and public.is_talent_publicly_visible(talent_id)
  )
);

drop policy if exists professional_provider_profiles_public_read on public.professional_provider_profiles;
drop policy if exists professional_provider_profiles_public_read_anon on public.professional_provider_profiles;
drop policy if exists professional_provider_profiles_read_authenticated on public.professional_provider_profiles;

create policy professional_provider_profiles_public_read_anon
on public.professional_provider_profiles
for select
to anon
using (private.professional_provider_has_public_listing(user_id));

create policy professional_provider_profiles_read_authenticated
on public.professional_provider_profiles
for select
to authenticated
using (
  private.professional_provider_has_public_listing(user_id)
  or user_id = (select auth.uid())
  or public.is_super_admin()
  or public.has_admin_permission('talent')
);

commit;

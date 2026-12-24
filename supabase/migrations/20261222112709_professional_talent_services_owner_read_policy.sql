create policy "professional_talent_services_owner_read"
on public.professional_talent_services
for select
to authenticated
using ((select auth.uid()) is not null and provider_id = (select auth.uid()));

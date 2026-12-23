-- Split public catalog reads from authenticated admin review access.
-- Anonymous SELECT must not invoke has_admin_permission(), which is
-- intentionally unavailable to anon after security hardening.

begin;

drop policy if exists talent_availability_select_visible on public.talent_availability;
drop policy if exists talent_availability_select_anon on public.talent_availability;
drop policy if exists talent_availability_select_authenticated on public.talent_availability;

create policy talent_availability_select_anon
on public.talent_availability
for select
to anon
using (public.is_talent_publicly_visible(talent_id));

create policy talent_availability_select_authenticated
on public.talent_availability
for select
to authenticated
using (
  talent_id = (select auth.uid())
  or public.has_admin_permission('talent')
  or public.is_talent_publicly_visible(talent_id)
);

drop policy if exists reviews_select_public on public.reviews;
drop policy if exists reviews_select_anon on public.reviews;
drop policy if exists reviews_select_authenticated on public.reviews;

create policy reviews_select_anon
on public.reviews
for select
to anon
using (is_visible is true);

create policy reviews_select_authenticated
on public.reviews
for select
to authenticated
using (
  is_visible is true
  or public.has_admin_permission('talent')
);

commit;

-- Public promotions were hidden from anon because the old combined policy
-- evaluated is_super_admin(), whose EXECUTE permission is not granted to anon.
-- Keep public reads limited to active promotions; authenticated admins retain
-- visibility of inactive promotions through the authenticated policy.

begin;

drop policy if exists promotions_select_public on public.promotions;
drop policy if exists promotions_select_anon on public.promotions;
drop policy if exists promotions_select_authenticated on public.promotions;

create policy promotions_select_anon
on public.promotions
for select
to anon
using (is_active is true);

create policy promotions_select_authenticated
on public.promotions
for select
to authenticated
using (
  is_active is true
  or public.is_super_admin()
);

commit;

begin;

drop policy if exists talent_media_select_public_or_owner on public.talent_media;
drop policy if exists talent_media_select_anon on public.talent_media;
drop policy if exists talent_media_select_authenticated on public.talent_media;

create policy talent_media_select_anon
on public.talent_media
for select
to anon
using (
  moderation_status = 'approved'
  and public.is_talent_publicly_visible(talent_id)
);

create policy talent_media_select_authenticated
on public.talent_media
for select
to authenticated
using (
  (moderation_status = 'approved' and public.is_talent_publicly_visible(talent_id))
  or talent_id = (select auth.uid())
  or public.is_super_admin()
  or public.has_admin_permission('talent')
);

commit;

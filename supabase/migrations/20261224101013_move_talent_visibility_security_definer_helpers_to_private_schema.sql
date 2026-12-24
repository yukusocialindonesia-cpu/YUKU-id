begin;

create or replace function private.is_talent_publicly_visible(p_talent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.users u
    join public.user_identities ui on ui.id = u.id
    join public.talent_profiles tp on tp.id = u.id
    where u.id = p_talent_id
      and u.role = 'talent'::public.user_role_type
      and u.account_status = 'active'::public.account_status_type
      and u.is_verified_18 is true
      and ui.ktp_verification_status = 'verified'::public.ktp_status_type
      and tp.is_approved is true
      and exists (
        select 1
        from public.talent_services ts
        where ts.talent_id = p_talent_id
          and ts.approval_status = 'approved'
          and ts.is_active is true
      )
  );
$function$;

create or replace function private.can_read_talent_media_object(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.talent_media tm
    where tm.storage_path = p_object_name
      and split_part(tm.storage_path, '/', 1) = tm.talent_id::text
      and (
        (tm.moderation_status = 'approved' and private.is_talent_publicly_visible(tm.talent_id))
        or auth.uid() = tm.talent_id
        or public.is_super_admin()
        or public.has_admin_permission('talent')
      )
  );
$function$;

revoke all on function private.is_talent_publicly_visible(uuid) from public;
revoke all on function private.can_read_talent_media_object(text) from public;
grant usage on schema private to anon, authenticated, service_role;
grant execute on function private.is_talent_publicly_visible(uuid) to anon, authenticated, service_role;
grant execute on function private.can_read_talent_media_object(text) to anon, authenticated, service_role;

drop policy if exists talent_availability_select_anon on public.talent_availability;
create policy talent_availability_select_anon
on public.talent_availability for select to anon
using (private.is_talent_publicly_visible(talent_id));

drop policy if exists talent_availability_select_authenticated on public.talent_availability;
create policy talent_availability_select_authenticated
on public.talent_availability for select to authenticated
using (
  talent_id = (select auth.uid())
  or public.has_admin_permission('talent'::text)
  or private.is_talent_publicly_visible(talent_id)
);

drop policy if exists talent_media_select_anon on public.talent_media;
create policy talent_media_select_anon
on public.talent_media for select to anon
using (
  moderation_status = 'approved'::text
  and private.is_talent_publicly_visible(talent_id)
);

drop policy if exists talent_media_select_authenticated on public.talent_media;
create policy talent_media_select_authenticated
on public.talent_media for select to authenticated
using (
  (
    moderation_status = 'approved'::text
    and private.is_talent_publicly_visible(talent_id)
  )
  or talent_id = (select auth.uid())
  or public.is_super_admin()
  or public.has_admin_permission('talent'::text)
);

drop policy if exists talent_services_select_public_anon on public.talent_services;
create policy talent_services_select_public_anon
on public.talent_services for select to anon
using (
  approval_status = 'approved'::text
  and is_active is true
  and private.is_talent_publicly_visible(talent_id)
);

drop policy if exists talent_services_select_authenticated on public.talent_services;
create policy talent_services_select_authenticated
on public.talent_services for select to authenticated
using (
  talent_id = (select auth.uid())
  or public.has_admin_permission('talent'::text)
  or (
    approval_status = 'approved'::text
    and is_active is true
    and private.is_talent_publicly_visible(talent_id)
  )
);

drop policy if exists talent_media_bucket_select_approved_or_owner on storage.objects;
create policy talent_media_bucket_select_approved_or_owner
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'talent-media'::text
  and private.can_read_talent_media_object(name)
);

do $migration$
declare
  v_definition text;
  v_old text := 'public.is_talent_publicly_visible(p_talent_id)';
  v_new text := 'private.is_talent_publicly_visible(p_talent_id)';
begin
  v_definition := pg_get_functiondef(
    'public.create_booking(uuid,text,public.booking_mode_type,timestamptz,numeric,text,text)'::regprocedure
  );
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected Activity booking helper call was not found; aborting.';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$migration$;

revoke all on function public.can_read_talent_media_object(text) from public, anon, authenticated;
revoke all on function public.is_talent_publicly_visible(uuid) from public, anon, authenticated, service_role;
drop function public.can_read_talent_media_object(text);
drop function public.is_talent_publicly_visible(uuid);

commit;

-- Role-scoped access to KTP and module-specific Storage buckets.
create or replace function public.can_admin_access_ktp(p_target_user_id uuid)
returns boolean language sql stable security definer set search_path to ''
as $function$
  select case
    when u.role='talent'::public.user_role_type then private.has_admin_permission(auth.uid(),'talent')
    when u.role='customer'::public.user_role_type then private.has_admin_permission(auth.uid(),'support')
    else false
  end
  from public.users u where u.id=p_target_user_id;
$function$;
revoke all on function public.can_admin_access_ktp(uuid) from public,anon;
grant execute on function public.can_admin_access_ktp(uuid) to authenticated;

alter policy user_identities_owner_or_admin_select on public.user_identities
using (auth.uid()=id or public.can_admin_access_ktp(id));
alter policy user_identities_owner_or_admin_update on public.user_identities
using (auth.uid()=id) with check (auth.uid()=id);

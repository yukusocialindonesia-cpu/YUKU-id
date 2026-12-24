
create or replace function public.admin_list_talent_services(
  p_status text,
  p_limit integer default null
)
returns setof public.talent_services
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not private.is_current_user_active()
     or not public.has_admin_permission('talent') then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  if p_status not in ('pending', 'approved') then
    raise exception 'Invalid service status' using errcode = '22023';
  end if;

  return query
    select ts.*
    from public.talent_services ts
    where ts.approval_status = p_status
    order by
      case when p_status = 'pending' then ts.created_at end asc,
      case when p_status = 'approved' then ts.updated_at end desc
    limit case when p_status = 'approved' then greatest(coalesce(p_limit, 100), 1) else null end;
end;
$$;

create or replace function public.talent_list_own_services()
returns setof public.talent_services
language sql
stable
security definer
set search_path = ''
as $$
  select ts.*
  from public.talent_services ts
  where auth.uid() is not null
    and private.is_current_user_active()
    and ts.talent_id = auth.uid()
  order by ts.created_at desc;
$$;

revoke all on function public.admin_list_talent_services(text, integer) from public, anon;
grant execute on function public.admin_list_talent_services(text, integer) to authenticated;
revoke all on function public.talent_list_own_services() from public, anon;
grant execute on function public.talent_list_own_services() to authenticated;

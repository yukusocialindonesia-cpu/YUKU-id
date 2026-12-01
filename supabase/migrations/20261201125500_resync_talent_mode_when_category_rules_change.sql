-- Recalculate Talent mode using only active categories.
-- Also re-sync profiles when category availability or activation rules change.
create or replace function private.sync_talent_service_mode(p_talent_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_offline boolean;
  v_has_online boolean;
  v_service_count integer;
  v_mode public.service_mode_type;
begin
  select
    count(*)::integer,
    coalesce(bool_or(ac.is_offline_available), false),
    coalesce(bool_or(ac.is_online_available), false)
  into v_service_count, v_has_offline, v_has_online
  from public.talent_services ts
  join public.activity_categories ac on ac.id = ts.activity_category_id
  where ts.talent_id = p_talent_id
    and ts.approval_status = 'approved'
    and ts.is_active = true
    and ac.is_active = true;

  if v_service_count = 0 or (not v_has_offline and not v_has_online) then
    return;
  end if;

  v_mode := case
    when v_has_offline and v_has_online then 'Offline & Online'::public.service_mode_type
    when v_has_offline then 'Offline Only'::public.service_mode_type
    else 'Online Only'::public.service_mode_type
  end;

  update public.talent_profiles
  set service_mode = v_mode,
      updated_at = now()
  where id = p_talent_id
    and service_mode is distinct from v_mode;
end;
$$;

create or replace function private.on_activity_category_mode_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_talent_id uuid;
begin
  for v_talent_id in
    select distinct ts.talent_id
    from public.talent_services ts
    where ts.activity_category_id = new.id
  loop
    perform private.sync_talent_service_mode(v_talent_id);
  end loop;
  return new;
end;
$$;

revoke all on function private.on_activity_category_mode_change() from public, anon, authenticated;

drop trigger if exists trg_sync_talent_mode_on_category_change on public.activity_categories;
create trigger trg_sync_talent_mode_on_category_change
after update of is_active, is_offline_available, is_online_available
on public.activity_categories
for each row
when (
  old.is_active is distinct from new.is_active
  or old.is_offline_available is distinct from new.is_offline_available
  or old.is_online_available is distinct from new.is_online_available
)
execute function private.on_activity_category_mode_change();

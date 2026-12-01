-- Keep Talent service mode synchronized with approved, active services.
-- A Talent can offer offline-only categories, online-only categories, or both.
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
    and ts.is_active = true;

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

create or replace function private.on_talent_service_mode_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.sync_talent_service_mode(old.talent_id);
    return old;
  end if;

  if tg_op = 'UPDATE' and old.talent_id is distinct from new.talent_id then
    perform private.sync_talent_service_mode(old.talent_id);
  end if;

  perform private.sync_talent_service_mode(new.talent_id);
  return new;
end;
$$;

revoke all on function private.sync_talent_service_mode(uuid) from public, anon, authenticated;
revoke all on function private.on_talent_service_mode_change() from public, anon, authenticated;

drop trigger if exists trg_sync_talent_service_mode on public.talent_services;
create trigger trg_sync_talent_service_mode
after insert or update of talent_id, activity_category_id, approval_status, is_active or delete
on public.talent_services
for each row execute function private.on_talent_service_mode_change();

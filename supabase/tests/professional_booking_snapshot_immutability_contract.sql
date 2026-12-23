-- Contract for professional booking snapshot immutability.
do $test$
declare
  v_definition text;
  v_normalized text;
  v_is_security_definer boolean;
begin
  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'bookings'
      and t.tgname = 'trg_guard_professional_booking_snapshot_update'
      and not t.tgisinternal
  ) then
    raise exception 'Professional booking snapshot update guard trigger is missing.';
  end if;

  select pg_get_functiondef(p.oid), p.prosecdef
    into v_definition, v_is_security_definer
  from pg_proc p
  where p.oid = 'public.guard_professional_booking_snapshot_update()'::regprocedure;

  -- PostgreSQL may omit the default SECURITY INVOKER clause from
  -- pg_get_functiondef, so assert the catalog flag instead of formatted SQL.
  v_normalized := regexp_replace(lower(v_definition), '\s+', ' ', 'g');

  if v_is_security_definer
     or position('new.booking_kind is distinct from old.booking_kind' in v_normalized) = 0
     or position('new.professional_talent_service_id is distinct from old.professional_talent_service_id' in v_normalized) = 0
     or position('new.professional_unit_rate_snapshot is distinct from old.professional_unit_rate_snapshot' in v_normalized) = 0
     or position('new.professional_policy_version_snapshot is distinct from old.professional_policy_version_snapshot' in v_normalized) = 0
     or position('service_role' in v_normalized) = 0
     or position('pg_trigger_depth' in v_normalized) > 0 then
    raise exception 'Professional booking snapshot guard does not enforce the expected immutable fields, invoker security, trusted backend bypass, or safe trigger-depth policy.';
  end if;

  -- The guard is update-only; it must not replace the separate fail-closed
  -- insert guard that blocks professional booking creation until lifecycle completion.
  if not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'bookings'
      and t.tgname = 'trg_guard_professional_booking_creation_disabled'
      and not t.tgisinternal
  ) then
    raise exception 'Existing professional booking creation fail-closed guard is missing.';
  end if;
end;
$test$;

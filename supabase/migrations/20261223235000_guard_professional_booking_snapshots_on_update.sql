-- Keep the new professional booking snapshot immutable to client-side updates.
-- This is a fail-closed compatibility guard; it does not create or enable checkout.
-- Trusted backend callbacks may update snapshots as part of a future reviewed lifecycle.
begin;

create or replace function public.guard_professional_booking_snapshot_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if session_user in ('postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role'
     or pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.booking_kind is distinct from old.booking_kind
     or new.professional_talent_service_id is distinct from old.professional_talent_service_id
     or new.professional_service_title_snapshot is distinct from old.professional_service_title_snapshot
     or new.professional_service_description_snapshot is distinct from old.professional_service_description_snapshot
     or new.professional_category_snapshot is distinct from old.professional_category_snapshot
     or new.professional_subcategory_snapshot is distinct from old.professional_subcategory_snapshot
     or new.professional_pricing_unit_snapshot is distinct from old.professional_pricing_unit_snapshot
     or new.professional_quantity_snapshot is distinct from old.professional_quantity_snapshot
     or new.professional_unit_rate_snapshot is distinct from old.professional_unit_rate_snapshot
     or new.professional_delivery_mode_snapshot is distinct from old.professional_delivery_mode_snapshot
     or new.professional_scope_snapshot is distinct from old.professional_scope_snapshot
     or new.professional_timezone_snapshot is distinct from old.professional_timezone_snapshot
     or new.professional_policy_version_snapshot is distinct from old.professional_policy_version_snapshot then
    raise exception 'Snapshot booking profesional tidak dapat diubah melalui aplikasi. Hubungi Support YUKU jika ada koreksi.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_guard_professional_booking_snapshot_update on public.bookings;
create trigger trg_guard_professional_booking_snapshot_update
before update on public.bookings
for each row execute function public.guard_professional_booking_snapshot_update();

revoke all on function public.guard_professional_booking_snapshot_update() from public, anon, authenticated;

comment on function public.guard_professional_booking_snapshot_update() is
  'Prevents client-side mutation of booking kind and professional price/service snapshots. Does not enable professional booking creation or checkout.';

commit;

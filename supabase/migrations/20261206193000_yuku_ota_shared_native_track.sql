-- Consolidate native app updates into one shared Android+iOS OTA track.
alter table public.yuku_ota_releases
  drop constraint if exists yuku_ota_releases_platform_check;

alter table public.yuku_ota_releases
  add constraint yuku_ota_releases_platform_check
    check (platform in ('android', 'ios', 'shared'));

insert into public.yuku_ota_releases (
  app_id, platform, version, bundle_path, checksum, active, created_at
)
select distinct on (app_id, version)
  app_id, 'shared', version, bundle_path, checksum, active, created_at
from public.yuku_ota_releases
where platform in ('android', 'ios')
order by app_id, version, active desc, created_at desc
on conflict (app_id, platform, version) do update
set bundle_path = excluded.bundle_path,
    checksum = excluded.checksum,
    active = excluded.active;

update public.yuku_ota_releases
set active = false
where platform in ('android', 'ios') and active = true;

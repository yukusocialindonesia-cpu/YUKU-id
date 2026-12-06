-- Separate self-hosted OTA release tracks for Android and iOS.
-- Existing shared releases are retained for both platforms so the migration
-- does not silently strand existing iOS installations.
alter table public.yuku_ota_releases
  add column platform text not null default 'android',
  add constraint yuku_ota_releases_platform_check
    check (platform in ('android', 'ios'));

alter table public.yuku_ota_releases
  drop constraint if exists yuku_ota_releases_app_version_unique;

alter table public.yuku_ota_releases
  add constraint yuku_ota_releases_app_platform_version_unique
    unique (app_id, platform, version);

insert into public.yuku_ota_releases (
  app_id, platform, version, bundle_path, checksum, active, created_at
)
select
  app_id, 'ios', version, bundle_path, checksum, active, created_at
from public.yuku_ota_releases
on conflict (app_id, platform, version) do nothing;

create index if not exists yuku_ota_releases_active_platform_idx
  on public.yuku_ota_releases (app_id, platform, created_at desc)
  where active = true;

-- YUKU self-hosted OTA release registry.
-- Only the service role (used by the OTA Edge Function and release tooling) can read/write releases.
create table if not exists public.yuku_ota_releases (
  id uuid primary key default gen_random_uuid(),
  app_id text not null,
  version text not null,
  bundle_path text not null,
  checksum text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint yuku_ota_releases_app_version_unique unique (app_id, version),
  constraint yuku_ota_releases_version_semver check (version ~ '^[0-9]+\\.[0-9]+\\.[0-9]+([+-][0-9A-Za-z.-]+)?$'),
  constraint yuku_ota_releases_checksum_sha256 check (checksum ~ '^[a-fA-F0-9]{64}$')
);

alter table public.yuku_ota_releases enable row level security;
revoke all on table public.yuku_ota_releases from anon, authenticated;
grant all on table public.yuku_ota_releases to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('yuku-ota', 'yuku-ota', true, 104857600, array['application/zip','application/octet-stream'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

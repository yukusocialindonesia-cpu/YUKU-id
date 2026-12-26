-- Private media storage for Mitra YUKU.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('merchant-media', 'merchant-media', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.merchant_media (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.merchant_businesses(id) on delete cascade,
  location_id uuid null references public.merchant_locations(id) on delete cascade,
  storage_path text not null unique,
  media_type text not null check (media_type in ('logo','cover','gallery')),
  alt_text text,
  sort_order integer not null default 0,
  created_by uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint merchant_media_location_business_match
    check (location_id is null or business_id is not null)
);

create index if not exists merchant_media_business_sort_idx
  on public.merchant_media (business_id, media_type, sort_order, created_at);
create index if not exists merchant_media_location_id_idx
  on public.merchant_media (location_id) where location_id is not null;
create index if not exists merchant_media_created_by_idx
  on public.merchant_media (created_by);

alter table public.merchant_media enable row level security;

drop policy if exists merchant_media_public_or_member_read on public.merchant_media;
create policy merchant_media_public_or_member_read
on public.merchant_media for select
to anon, authenticated
using (
  exists (
    select 1 from public.merchant_businesses mb
    where mb.id = merchant_media.business_id
      and mb.review_status = 'approved'
  )
  or private.has_merchant_business_access(business_id)
  or private.is_merchant_admin()
);

drop policy if exists merchant_media_owner_manager_insert on public.merchant_media;
create policy merchant_media_owner_manager_insert
on public.merchant_media for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and private.has_merchant_business_access(business_id, array['owner','manager'])
  and (
    location_id is null
    or exists (
      select 1 from public.merchant_locations ml
      where ml.id = merchant_media.location_id
        and ml.business_id = merchant_media.business_id
    )
  )
);

drop policy if exists merchant_media_owner_manager_update on public.merchant_media;
create policy merchant_media_owner_manager_update
on public.merchant_media for update
to authenticated
using (private.has_merchant_business_access(business_id, array['owner','manager']))
with check (
  private.has_merchant_business_access(business_id, array['owner','manager'])
  and (
    location_id is null
    or exists (
      select 1 from public.merchant_locations ml
      where ml.id = merchant_media.location_id
        and ml.business_id = merchant_media.business_id
    )
  )
);

drop policy if exists merchant_media_owner_manager_delete on public.merchant_media;
create policy merchant_media_owner_manager_delete
on public.merchant_media for delete
to authenticated
using (private.has_merchant_business_access(business_id, array['owner','manager']));

grant select on public.merchant_media to anon, authenticated;
grant insert, update, delete on public.merchant_media to authenticated;

drop policy if exists merchant_media_storage_owner_manager_read on storage.objects;
create policy merchant_media_storage_owner_manager_read
on storage.objects for select
to authenticated
using (
  bucket_id = 'merchant-media'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (
    private.has_merchant_business_access(((storage.foldername(name))[1])::uuid)
    or private.is_merchant_admin()
  )
);

drop policy if exists merchant_media_storage_owner_manager_insert on storage.objects;
create policy merchant_media_storage_owner_manager_insert
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'merchant-media'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and private.has_merchant_business_access(((storage.foldername(name))[1])::uuid, array['owner','manager'])
);

drop policy if exists merchant_media_storage_owner_manager_update on storage.objects;
create policy merchant_media_storage_owner_manager_update
on storage.objects for update
to authenticated
using (
  bucket_id = 'merchant-media'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and private.has_merchant_business_access(((storage.foldername(name))[1])::uuid, array['owner','manager'])
)
with check (
  bucket_id = 'merchant-media'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and private.has_merchant_business_access(((storage.foldername(name))[1])::uuid, array['owner','manager'])
);

drop policy if exists merchant_media_storage_owner_manager_delete on storage.objects;
create policy merchant_media_storage_owner_manager_delete
on storage.objects for delete
to authenticated
using (
  bucket_id = 'merchant-media'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and private.has_merchant_business_access(((storage.foldername(name))[1])::uuid, array['owner','manager'])
);
-- Keep the applied Production indexes represented in the repository migration history.
create index if not exists merchant_media_location_id_idx
  on public.merchant_media (location_id)
  where location_id is not null;

create index if not exists merchant_media_created_by_idx
  on public.merchant_media (created_by);

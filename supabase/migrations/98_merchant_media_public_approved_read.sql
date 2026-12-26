-- Allow public visitors to read only media belonging to approved Mitra YUKU businesses.
-- Keep the existing authenticated owner/manager/admin Storage policy unchanged.
-- The bucket remains private; the application uses signed URLs.
drop policy if exists merchant_media_storage_public_approved_read on storage.objects;
create policy merchant_media_storage_public_approved_read
on storage.objects for select
to anon
using (
  bucket_id = 'merchant-media'
  and exists (
    select 1
    from public.merchant_media mm
    join public.merchant_businesses mb on mb.id = mm.business_id
    where mm.storage_path = storage.objects.name
      and mb.review_status = 'approved'
  )
);

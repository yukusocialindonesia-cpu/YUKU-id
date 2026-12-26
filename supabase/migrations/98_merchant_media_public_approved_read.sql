-- Allow public visitors to read only media belonging to approved Mitra YUKU businesses.
-- The bucket remains private; signed URLs are still used by the application.
drop policy if exists merchant_media_storage_owner_manager_read on storage.objects;
drop policy if exists merchant_media_storage_public_approved_read on storage.objects;
create policy merchant_media_storage_public_approved_read
on storage.objects for select
to anon, authenticated
using (
  bucket_id = 'merchant-media'
  and exists (
    select 1
    from public.merchant_media mm
    join public.merchant_businesses mb on mb.id = mm.business_id
    where mm.storage_path = storage.objects.name
      and mb.review_status = 'approved'
  )
  or (
    bucket_id = 'merchant-media'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (
      private.has_merchant_business_access(((storage.foldername(name))[1])::uuid)
      or private.is_merchant_admin()
    )
  )
);

drop policy if exists ktp_documents_owner_or_admin_select on storage.objects;
create policy ktp_documents_owner_or_admin_select
on storage.objects
for select
to authenticated
using (
  bucket_id = 'ktp-documents'::text
  and (
    (auth.uid())::text = (storage.foldername(name))[1]
    or public.can_admin_access_ktp(((storage.foldername(name))[1])::uuid)
  )
);

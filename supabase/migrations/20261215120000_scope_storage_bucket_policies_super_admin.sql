-- Storage policy refinements are deferred to migration 999 because the
-- baseline policies are created by legacy numeric migrations (15, 16, 38)
-- and the site-branding foundation migration. Do not alter them before they exist.

ALTER POLICY ktp_documents_owner_or_admin_select ON storage.objects
  USING (
    bucket_id = 'ktp-documents'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.can_admin_access_ktp(((storage.foldername(name))[1])::uuid)
    )
  );

ALTER POLICY branding_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'branding' AND public.is_super_admin());
ALTER POLICY branding_admin_update ON storage.objects
  USING (bucket_id = 'branding' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'branding' AND public.is_super_admin());
ALTER POLICY branding_admin_delete ON storage.objects
  USING (bucket_id = 'branding' AND public.is_super_admin());

ALTER POLICY hero_bucket_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_update ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_delete ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin());
ALTER POLICY hero_bucket_admin_select ON storage.objects
  USING (bucket_id = 'hero' AND public.is_super_admin());

ALTER POLICY promotions_bucket_admin_insert ON storage.objects
  WITH CHECK (bucket_id = 'promotions' AND public.is_super_admin());
ALTER POLICY promotions_bucket_admin_update ON storage.objects
  USING (bucket_id = 'promotions' AND public.is_super_admin())
  WITH CHECK (bucket_id = 'promotions' AND public.is_super_admin());
ALTER POLICY promotions_bucket_admin_delete ON storage.objects
  USING (bucket_id = 'promotions' AND public.is_super_admin());

ALTER POLICY talent_media_bucket_owner_delete ON storage.objects
  USING (
    bucket_id = 'talent-media'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.has_admin_permission('talent')
    )
  );

-- The admin summary RPC is introduced by the later scoped-RPC migration.
-- Apply its grants only after that function exists in the replay history.
REVOKE ALL ON FUNCTION public.get_admin_user_summaries(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_user_summaries(uuid[]) TO authenticated;

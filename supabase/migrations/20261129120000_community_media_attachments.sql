-- Community photo/video attachments.
ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS media jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.community_posts
  DROP CONSTRAINT IF EXISTS community_posts_media_shape_check;
ALTER TABLE public.community_posts
  ADD CONSTRAINT community_posts_media_shape_check CHECK (
    CASE WHEN jsonb_typeof(media) = 'array' THEN
      jsonb_array_length(media) <= 5
      AND (NOT (media @> '[{"type":"video"}]'::jsonb) OR jsonb_array_length(media) = 1)
    ELSE false END
  );

-- Allow media-only posts while retaining the existing text length limit.
ALTER TABLE public.community_posts
  DROP CONSTRAINT IF EXISTS community_posts_body_check;
ALTER TABLE public.community_posts
  ADD CONSTRAINT community_posts_body_check CHECK (
    char_length(btrim(body)) BETWEEN 1 AND 1200
    OR (char_length(btrim(body)) = 0 AND CASE WHEN jsonb_typeof(media) = 'array' THEN jsonb_array_length(media) > 0 ELSE false END)
  );

-- The bucket is public for reading published community media; writes and deletes
-- are restricted to the authenticated owner's first path segment.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'community-media',
  'community-media',
  true,
  52428800,
  ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS community_media_owner_upload ON storage.objects;
CREATE POLICY community_media_owner_upload ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'community-media'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_identities ui ON ui.id = u.id
    JOIN public.talent_profiles tp ON tp.id = u.id
    WHERE u.id = (SELECT auth.uid())
      AND u.role = 'talent'::public.user_role_type
      AND u.account_status = 'active'::public.account_status_type
      AND u.is_verified_18 IS TRUE
      AND ui.ktp_verification_status = 'verified'::public.ktp_status_type
      AND tp.is_approved IS TRUE
  )
);

DROP POLICY IF EXISTS community_media_owner_delete ON storage.objects;
CREATE POLICY community_media_owner_delete ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'community-media'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

-- Prevent authenticated members from attaching another member's storage path.
DROP POLICY IF EXISTS community_posts_member_insert ON public.community_posts;
CREATE POLICY community_posts_member_insert ON public.community_posts
FOR INSERT TO authenticated
WITH CHECK (
  author_id = (SELECT auth.uid())
  AND status = 'published'
  AND EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_identities ui ON ui.id = u.id
    JOIN public.talent_profiles tp ON tp.id = u.id
    WHERE u.id = (SELECT auth.uid())
      AND u.role = 'talent'::public.user_role_type
      AND u.account_status = 'active'::public.account_status_type
      AND u.is_verified_18 IS TRUE
      AND ui.ktp_verification_status = 'verified'::public.ktp_status_type
      AND tp.is_approved IS TRUE
  )
  AND NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(media) AS item
    WHERE item->>'type' IS NULL
       OR item->>'type' NOT IN ('image', 'video')
       OR item->>'path' IS NULL
       OR (item->>'path') NOT LIKE (SELECT auth.uid())::text || '/%'
  )
);


-- Customers may comment, but only approved Talent may react with likes.
DROP POLICY IF EXISTS community_likes_member_insert ON public.community_likes;
CREATE POLICY community_likes_member_insert ON public.community_likes
FOR INSERT TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_identities ui ON ui.id = u.id
    JOIN public.talent_profiles tp ON tp.id = u.id
    WHERE u.id = (SELECT auth.uid())
      AND u.role = 'talent'::public.user_role_type
      AND u.account_status = 'active'::public.account_status_type
      AND u.is_verified_18 IS TRUE
      AND ui.ktp_verification_status = 'verified'::public.ktp_status_type
      AND tp.is_approved IS TRUE
  )
  AND EXISTS (
    SELECT 1 FROM public.community_posts p
    WHERE p.id = post_id AND p.status = 'published'
  )
);

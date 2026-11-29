-- Community photo/video attachments.
ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS media jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.community_posts
  DROP CONSTRAINT IF EXISTS community_posts_media_shape_check;
ALTER TABLE public.community_posts
  ADD CONSTRAINT community_posts_media_shape_check CHECK (
    jsonb_typeof(media) = 'array'
    AND jsonb_array_length(media) <= 5
    AND (
      jsonb_array_length(media) = 0
      OR NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(media) AS item
        WHERE item->>'type' NOT IN ('image', 'video')
          OR NULLIF(item->>'path', '') IS NULL
          OR NULLIF(item->>'url', '') IS NULL
      )
    )
  );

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
);

DROP POLICY IF EXISTS community_media_owner_delete ON storage.objects;
CREATE POLICY community_media_owner_delete ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'community-media'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

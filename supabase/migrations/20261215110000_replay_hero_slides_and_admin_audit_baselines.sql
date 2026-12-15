-- Clean-replay foundation for objects historically created by legacy migrations
-- 38 and 39. The timestamped chain must not depend on short-name files that are
-- not replayed consistently by Supabase CLI.
--
-- Existing Production objects are preserved: tables/functions are created only
-- when absent, and policies are created only when their named baseline is absent.

CREATE TABLE IF NOT EXISTS public.hero_slides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(150) NOT NULL DEFAULT 'Slide YUKU',
  image_url TEXT NOT NULL,
  mobile_image_url TEXT,
  link_url TEXT,
  storage_path TEXT,
  mobile_storage_path TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hero_slides_active_order
  ON public.hero_slides (is_active, sort_order ASC, created_at DESC);

CREATE OR REPLACE FUNCTION public.set_hero_slides_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_hero_slides_updated_at ON public.hero_slides;
CREATE TRIGGER trg_hero_slides_updated_at
  BEFORE UPDATE ON public.hero_slides
  FOR EACH ROW
  EXECUTE FUNCTION public.set_hero_slides_updated_at();

ALTER TABLE public.hero_slides ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.hero_slides TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.hero_slides TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'hero_slides'
      AND policyname = 'hero_slides_select_public'
  ) THEN
    CREATE POLICY hero_slides_select_public ON public.hero_slides
      FOR SELECT USING (is_active = TRUE OR (SELECT public.is_super_admin()));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'hero_slides'
      AND policyname = 'hero_slides_admin_insert'
  ) THEN
    CREATE POLICY hero_slides_admin_insert ON public.hero_slides
      FOR INSERT WITH CHECK ((SELECT public.is_super_admin()));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'hero_slides'
      AND policyname = 'hero_slides_admin_update'
  ) THEN
    CREATE POLICY hero_slides_admin_update ON public.hero_slides
      FOR UPDATE USING ((SELECT public.is_super_admin()))
      WITH CHECK ((SELECT public.is_super_admin()));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'hero_slides'
      AND policyname = 'hero_slides_admin_delete'
  ) THEN
    CREATE POLICY hero_slides_admin_delete ON public.hero_slides
      FOR DELETE USING ((SELECT public.is_super_admin()));
  END IF;
END
$$;

INSERT INTO storage.buckets (id, name, public)
VALUES ('hero', 'hero', TRUE)
ON CONFLICT (id) DO UPDATE SET public = TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'hero_bucket_admin_select'
  ) THEN
    CREATE POLICY hero_bucket_admin_select ON storage.objects
      FOR SELECT USING (bucket_id = 'hero' AND (SELECT public.is_super_admin()));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'hero_bucket_admin_insert'
  ) THEN
    CREATE POLICY hero_bucket_admin_insert ON storage.objects
      FOR INSERT WITH CHECK (bucket_id = 'hero' AND (SELECT public.is_super_admin()));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'hero_bucket_admin_update'
  ) THEN
    CREATE POLICY hero_bucket_admin_update ON storage.objects
      FOR UPDATE USING (bucket_id = 'hero' AND (SELECT public.is_super_admin()))
      WITH CHECK (bucket_id = 'hero' AND (SELECT public.is_super_admin()));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname = 'hero_bucket_admin_delete'
  ) THEN
    CREATE POLICY hero_bucket_admin_delete ON storage.objects
      FOR DELETE USING (bucket_id = 'hero' AND (SELECT public.is_super_admin()));
  END IF;
END
$$;

-- Recreate the legacy Admin audit read policy only when it is absent, with the
-- final Super Admin-only predicate from the outset.
GRANT SELECT ON public.admin_audit_logs TO authenticated;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'admin_audit_logs'
      AND policyname = 'admin_audit_logs_select_admin'
  ) THEN
    CREATE POLICY admin_audit_logs_select_admin
      ON public.admin_audit_logs
      FOR SELECT TO authenticated
      USING ((SELECT public.is_super_admin()));
  END IF;
END
$$;

ALTER POLICY hero_slides_select_public ON public.hero_slides
  USING (is_active OR public.is_super_admin());
ALTER POLICY hero_slides_admin_insert ON public.hero_slides
  WITH CHECK (public.is_super_admin());
ALTER POLICY hero_slides_admin_update ON public.hero_slides
  USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
ALTER POLICY hero_slides_admin_delete ON public.hero_slides
  USING (public.is_super_admin());
ALTER POLICY admin_audit_logs_select_admin ON public.admin_audit_logs
  USING (public.is_super_admin());

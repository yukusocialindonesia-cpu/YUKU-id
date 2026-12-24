-- Compatibility replay for an obsolete second platform-split migration.
-- The earlier 20261206155704 migration already introduced platform-scoped
-- releases, and 20261206155909 subsequently consolidated them into "shared".
-- Keep this historical migration safe on clean replay without reverting the
-- shared native release track or duplicating iOS rows.

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'yuku_ota_releases'
      AND column_name = 'platform'
  ) THEN
    ALTER TABLE public.yuku_ota_releases
      ADD COLUMN platform text NOT NULL DEFAULT 'android';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.yuku_ota_releases'::regclass
      AND conname = 'yuku_ota_releases_platform_check'
  ) THEN
    ALTER TABLE public.yuku_ota_releases
      ADD CONSTRAINT yuku_ota_releases_platform_check
      CHECK (platform IN ('android', 'ios', 'shared'));
  END IF;

  ALTER TABLE public.yuku_ota_releases
    DROP CONSTRAINT IF EXISTS yuku_ota_releases_app_version_unique;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.yuku_ota_releases'::regclass
      AND conname = 'yuku_ota_releases_app_platform_version_unique'
  ) THEN
    ALTER TABLE public.yuku_ota_releases
      ADD CONSTRAINT yuku_ota_releases_app_platform_version_unique
      UNIQUE (app_id, platform, version);
  END IF;
END
$migration$;

CREATE INDEX IF NOT EXISTS yuku_ota_releases_active_platform_idx
  ON public.yuku_ota_releases (app_id, platform, created_at DESC)
  WHERE active = true;

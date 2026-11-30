-- Allow each activity category to support Online, Offline, or both.
ALTER TABLE public.activity_categories
  ADD COLUMN IF NOT EXISTS is_offline_available BOOLEAN NOT NULL DEFAULT TRUE;

-- Preserve the intended online-only category while existing in-person categories remain offline.
UPDATE public.activity_categories
SET is_offline_available = FALSE
WHERE is_online_available = TRUE
  AND id = 'ngobrol-online';

-- Guard against categories that accidentally expose no booking mode.
ALTER TABLE public.activity_categories
  DROP CONSTRAINT IF EXISTS activity_categories_at_least_one_mode_check;
ALTER TABLE public.activity_categories
  ADD CONSTRAINT activity_categories_at_least_one_mode_check
  CHECK (is_online_available = TRUE OR is_offline_available = TRUE);

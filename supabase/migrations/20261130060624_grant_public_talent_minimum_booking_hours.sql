-- Safe on migration histories where the minimum_booking_hours column is
-- introduced by a later migration. The grant is applied again after the
-- column exists in 20261130075000.
DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'talent_profiles'
      AND column_name = 'minimum_booking_hours'
  ) THEN
    EXECUTE 'GRANT SELECT (minimum_booking_hours) ON TABLE public.talent_profiles TO anon';
  END IF;
END
$migration$;

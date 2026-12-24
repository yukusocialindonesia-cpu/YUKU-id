-- Restore the hero-slides trigger function before the historical privilege
-- hardening migration revokes its EXECUTE grant. The legacy migration
-- 38_hero_slides.sql is sorted after timestamped migrations by Supabase CLI,
-- while 20261118074837_recreate_hero_slides_match_app_schema.sql also needs
-- this function before creating its trigger. The later legacy cleanup
-- migration intentionally drops this function and table.
CREATE OR REPLACE FUNCTION public.set_hero_slides_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

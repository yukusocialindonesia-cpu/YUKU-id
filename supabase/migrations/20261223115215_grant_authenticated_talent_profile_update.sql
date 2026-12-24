-- Restore the missing table-level UPDATE privilege for authenticated Talent owners.
-- Row access remains restricted by the existing talent_profiles UPDATE RLS policies.
GRANT UPDATE ON TABLE public.talent_profiles TO authenticated;

DO $verify$
BEGIN
  IF NOT has_table_privilege('authenticated', 'public.talent_profiles', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated is still missing UPDATE on public.talent_profiles';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'talent_profiles'
      AND p.polcmd = 'w'
      AND pg_get_expr(p.polqual, p.polrelid) ILIKE '%auth.uid%'
      AND pg_get_expr(p.polwithcheck, p.polrelid) ILIKE '%auth.uid%'
  ) THEN
    RAISE EXCEPTION 'Expected owner-scoped UPDATE RLS policy not found; refusing unsafe grant.';
  END IF;
END;
$verify$;

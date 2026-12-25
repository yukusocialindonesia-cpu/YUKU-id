-- Keep private visibility helpers internal. Public SECURITY DEFINER wrappers remain
-- available to RLS policies and public catalog reads.
BEGIN;

REVOKE EXECUTE ON FUNCTION private.is_talent_profile_publicly_visible(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION private.is_professional_talent_publicly_visible(uuid)
  FROM PUBLIC, anon, authenticated;

DO $verify$
BEGIN
  IF has_function_privilege('anon', 'private.is_talent_profile_publicly_visible(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'private.is_talent_profile_publicly_visible(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Private Talent visibility helper remains directly executable by client roles.';
  END IF;
  IF has_function_privilege('anon', 'private.is_professional_talent_publicly_visible(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'private.is_professional_talent_publicly_visible(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Private Professional visibility helper remains directly executable by client roles.';
  END IF;
  IF NOT has_function_privilege('anon', 'public.is_talent_profile_publicly_visible(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.is_talent_profile_publicly_visible(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.is_professional_talent_publicly_visible(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.is_professional_talent_publicly_visible(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Public visibility wrappers lost required client execution privileges.';
  END IF;
END;
$verify$;

COMMIT;

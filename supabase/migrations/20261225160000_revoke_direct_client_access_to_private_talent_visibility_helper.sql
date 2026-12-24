-- The helper is called internally by SECURITY DEFINER RPCs. Clients must not
-- be able to invoke it directly through the Data API.
REVOKE EXECUTE ON FUNCTION private.is_talent_profile_publicly_visible(uuid)
  FROM PUBLIC, anon, authenticated;

DO $verify$
BEGIN
  IF has_function_privilege(
    'anon',
    'private.is_talent_profile_publicly_visible(uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'anon still has EXECUTE on private talent visibility helper';
  END IF;

  IF has_function_privilege(
    'authenticated',
    'private.is_talent_profile_publicly_visible(uuid)',
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'authenticated still has EXECUTE on private talent visibility helper';
  END IF;
END;
$verify$;

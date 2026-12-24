REVOKE UPDATE ON TABLE public.talent_profiles FROM authenticated;
GRANT UPDATE (
  avatar_url, city, gender, headline, bio, hourly_rate, online_chat_rate,
  service_mode, languages, interests, updated_at
) ON TABLE public.talent_profiles TO authenticated;

DO $verify$
BEGIN
  IF has_table_privilege('authenticated', 'public.talent_profiles', 'UPDATE') THEN
    RAISE EXCEPTION 'Broad table UPDATE privilege still exists';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.talent_profiles', 'avatar_url', 'UPDATE') THEN
    RAISE EXCEPTION 'Avatar column UPDATE privilege missing';
  END IF;
  IF has_column_privilege('authenticated', 'public.talent_profiles', 'display_name', 'UPDATE') THEN
    RAISE EXCEPTION 'display_name UPDATE must remain restricted to Admin review';
  END IF;
END;
$verify$;

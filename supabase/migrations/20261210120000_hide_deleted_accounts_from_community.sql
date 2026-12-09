-- Hide Community content authored by accounts removed through Super Admin account management.
-- Keep the original text and moderation history; only remove it from public display.
CREATE OR REPLACE FUNCTION public.hide_deleted_account_community_content(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  UPDATE public.community_posts
     SET status = 'hidden',
         author_display_name = 'Anggota yang dihapus',
         updated_at = now()
   WHERE author_id = p_user_id;

  UPDATE public.community_comments
     SET status = 'hidden',
         author_display_name = 'Anggota yang dihapus'
   WHERE author_id = p_user_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.hide_deleted_account_community_content(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hide_deleted_account_community_content(uuid) TO service_role;

-- Backfill accounts already anonymized by the account-management flow.
DO $backfill$
DECLARE
  v_user record;
BEGIN
  FOR v_user IN
    SELECT id FROM public.users
    WHERE email LIKE 'deleted+%@accounts.yuku.invalid'
  LOOP
    PERFORM public.hide_deleted_account_community_content(v_user.id);
  END LOOP;
END;
$backfill$;

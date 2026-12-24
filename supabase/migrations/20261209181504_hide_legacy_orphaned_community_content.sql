-- Also hide legacy Community content whose author_id was nulled by ON DELETE SET NULL.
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
   WHERE author_id = p_user_id
      OR author_display_name = 'Anggota yang dihapus';

  UPDATE public.community_comments
     SET status = 'hidden',
         author_display_name = 'Anggota yang dihapus'
   WHERE author_id = p_user_id
      OR author_display_name = 'Anggota yang dihapus';
END;
$function$;

REVOKE ALL ON FUNCTION public.hide_deleted_account_community_content(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hide_deleted_account_community_content(uuid) TO service_role;

-- Hide already orphaned legacy posts/comments while preserving their content for audit.
UPDATE public.community_posts
SET status = 'hidden', updated_at = now()
WHERE author_display_name = 'Anggota yang dihapus'
  AND status <> 'hidden';

UPDATE public.community_comments
SET status = 'hidden'
WHERE author_display_name = 'Anggota yang dihapus'
  AND status <> 'hidden';

-- Allow members to remove their own community content and moderators to remove any content.
-- Content is soft-removed so moderation/report evidence and author history remain intact.

CREATE OR REPLACE FUNCTION public.get_my_community_deletable_content()
RETURNS TABLE(content_type text, content_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT 'post'::text, p.id
  FROM public.community_posts p
  WHERE auth.uid() IS NOT NULL
    AND (p.author_id = auth.uid() OR private.community_can_moderate())
    AND p.status = 'published'
  UNION ALL
  SELECT 'comment'::text, c.id
  FROM public.community_comments c
  WHERE auth.uid() IS NOT NULL
    AND (c.author_id = auth.uid() OR private.community_can_moderate())
    AND c.status = 'published';
$function$;

REVOKE ALL ON FUNCTION public.get_my_community_deletable_content() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_community_deletable_content() TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_community_post(p_post_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Silakan masuk untuk menghapus postingan'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.community_posts
  SET status = 'removed',
      moderated_at = now(),
      moderated_by = auth.uid(),
      moderation_note = CASE
        WHEN author_id = auth.uid() THEN 'Dihapus oleh pemilik postingan'
        ELSE 'Dihapus oleh moderator Komunitas'
      END,
      updated_at = now()
  WHERE id = p_post_id
    AND status = 'published'
    AND (author_id = auth.uid() OR private.community_can_moderate());

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Postingan tidak ditemukan atau kamu tidak memiliki izin menghapusnya'
      USING ERRCODE = '42501';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_community_comment(p_comment_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Silakan masuk untuk menghapus komentar'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.community_comments
  SET status = 'removed',
      moderated_at = now(),
      moderated_by = auth.uid(),
      moderation_note = CASE
        WHEN author_id = auth.uid() THEN 'Dihapus oleh pemilik komentar'
        ELSE 'Dihapus oleh moderator Komunitas'
      END
  WHERE id = p_comment_id
    AND status = 'published'
    AND (author_id = auth.uid() OR private.community_can_moderate());

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Komentar tidak ditemukan atau kamu tidak memiliki izin menghapusnya'
      USING ERRCODE = '42501';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_community_post(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_community_comment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_community_post(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_community_comment(uuid) TO authenticated;

-- Keep the visible comment total in sync when a comment is hidden or removed.
CREATE OR REPLACE FUNCTION public.update_community_comment_count_on_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_delta integer;
BEGIN
  IF OLD.status = 'published' AND NEW.status <> 'published' THEN
    v_delta := -1;
  ELSIF OLD.status <> 'published' AND NEW.status = 'published' THEN
    v_delta := 1;
  ELSE
    RETURN NEW;
  END IF;

  UPDATE public.community_posts
  SET comments_count = GREATEST(0, comments_count + v_delta)
  WHERE id = NEW.post_id;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_community_comment_count_on_status_change() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_community_comment_status_counter ON public.community_comments;
CREATE TRIGGER trg_community_comment_status_counter
AFTER UPDATE OF status ON public.community_comments
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.update_community_comment_count_on_status_change();

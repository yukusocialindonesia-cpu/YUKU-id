
-- Community publishing is reserved for approved, active Talents.
-- Members retain read, like, report, and comment capabilities.
DROP POLICY IF EXISTS community_posts_member_insert ON public.community_posts;
DROP POLICY IF EXISTS community_posts_approved_talent_insert ON public.community_posts;
CREATE POLICY community_posts_approved_talent_insert
ON public.community_posts
FOR INSERT
TO authenticated
WITH CHECK (
  author_id = (SELECT auth.uid())
  AND status = 'published'
  AND EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.talent_profiles tp ON tp.id = u.id
    WHERE u.id = (SELECT auth.uid())
      AND u.account_status = 'active'::public.account_status_type
      AND tp.is_approved IS TRUE
  )
);

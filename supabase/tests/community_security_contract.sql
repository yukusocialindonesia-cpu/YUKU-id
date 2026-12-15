-- Read-only Community RLS contract for the disposable local migration replay.
DO $community_contract$
DECLARE
  v_qual TEXT;
  v_check TEXT;
  v_name TEXT;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['community_posts','community_comments','community_likes','community_reports'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=v_name AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'Community table missing or RLS disabled: %', v_name;
    END IF;
  END LOOP;

  SELECT qual INTO v_qual FROM pg_policies
  WHERE schemaname='public' AND tablename='community_posts'
    AND policyname='community_posts_public_read';
  IF v_qual IS NULL OR position('published' IN lower(v_qual))=0 THEN
    RAISE EXCEPTION 'Public Community post reads must be limited to published posts';
  END IF;

  SELECT with_check INTO v_check FROM pg_policies
  WHERE schemaname='public' AND tablename='community_posts'
    AND policyname='community_posts_approved_talent_insert';
  IF v_check IS NULL
     OR position('role' IN lower(v_check))=0
     OR position('talent' IN lower(v_check))=0
     OR position('account_status' IN lower(v_check))=0
     OR position('active' IN lower(v_check))=0
     OR position('is_approved' IN lower(v_check))=0 THEN
    RAISE EXCEPTION 'Community post creation must require an active approved Talent account';
  END IF;

  SELECT with_check INTO v_check FROM pg_policies
  WHERE schemaname='public' AND tablename='community_comments'
    AND policyname='community_comments_member_insert';
  IF v_check IS NULL OR position('auth.uid' IN lower(v_check))=0
     OR position('published' IN lower(v_check))=0 THEN
    RAISE EXCEPTION 'Community comments must be owner-authored and attached to published posts';
  END IF;

  SELECT with_check INTO v_check FROM pg_policies
  WHERE schemaname='public' AND tablename='community_likes'
    AND policyname='community_likes_member_insert';
  IF v_check IS NULL OR position('auth.uid' IN lower(v_check))=0
     OR position('published' IN lower(v_check))=0 THEN
    RAISE EXCEPTION 'Community likes must be owner-authored and attached to published posts';
  END IF;

  SELECT with_check INTO v_check FROM pg_policies
  WHERE schemaname='public' AND tablename='community_reports'
    AND policyname='community_reports_member_insert';
  IF v_check IS NULL OR position('reporter_id' IN lower(v_check))=0
     OR position('published' IN lower(v_check))=0 THEN
    RAISE EXCEPTION 'Community reports must be submitted by the reporter for published content';
  END IF;

  SELECT qual INTO v_qual FROM pg_policies
  WHERE schemaname='public' AND tablename='community_reports'
    AND policyname='community_reports_owner_or_moderator_read';
  IF v_qual IS NULL OR position('community_can_moderate' IN lower(v_qual))=0 THEN
    RAISE EXCEPTION 'Community report reads must be owner- or moderator-scoped';
  END IF;

  IF to_regprocedure('private.community_can_moderate()') IS NULL THEN
    RAISE EXCEPTION 'Private Community moderator helper is missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='community_reports' AND cmd='UPDATE'
  ) THEN
    RAISE EXCEPTION 'Community reports must not expose direct UPDATE policies';
  END IF;
END;
$community_contract$;

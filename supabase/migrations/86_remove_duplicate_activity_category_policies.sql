-- Remove two duplicate permissive policies on activity_categories.
-- The remaining policies retain the exact same Super Admin authorization.
DROP POLICY IF EXISTS activity_categories_admin_insert ON public.activity_categories;
DROP POLICY IF EXISTS activity_categories_admin_update ON public.activity_categories;

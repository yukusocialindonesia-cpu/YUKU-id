DROP POLICY IF EXISTS professional_talent_services_admin_read ON public.professional_talent_services;
CREATE POLICY professional_talent_services_admin_read
ON public.professional_talent_services
FOR SELECT
TO authenticated
USING (
  (SELECT auth.uid()) IS NOT NULL
  AND (public.is_super_admin() OR public.has_admin_permission('talent'))
);
COMMENT ON POLICY professional_talent_services_admin_read ON public.professional_talent_services IS 'Allows authenticated Super Admins and Talent-permission admins to read professional service rows for moderation queues; does not grant access to ordinary users.';

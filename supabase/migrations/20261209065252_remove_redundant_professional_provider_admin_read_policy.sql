-- Owner read policy already includes both Super Admin and Talent Admin
-- permission checks, so the separate admin read policy is redundant.
DROP POLICY IF EXISTS professional_provider_profiles_admin_read ON public.professional_provider_profiles;

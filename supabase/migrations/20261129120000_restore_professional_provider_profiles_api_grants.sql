-- Restore API privileges while keeping row access controlled by existing RLS policies.
GRANT SELECT ON TABLE public.professional_provider_profiles TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.professional_provider_profiles TO authenticated;

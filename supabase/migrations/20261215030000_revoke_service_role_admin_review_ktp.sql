-- KTP review is an authenticated, permission-scoped Admin action.
-- PostgreSQL grants EXECUTE to PUBLIC by default for newly created functions;
-- revoke inherited/public access explicitly, then grant only authenticated.
REVOKE ALL ON FUNCTION public.admin_review_ktp(uuid, public.ktp_status_type, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_review_ktp(uuid, public.ktp_status_type, text)
  TO authenticated;

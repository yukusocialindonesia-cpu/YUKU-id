-- KTP review is an authenticated, permission-scoped Admin action.
-- A service-role caller has no Admin session identity and has no documented
-- backend use case for this RPC, so remove the unnecessary direct grant.
REVOKE EXECUTE ON FUNCTION public.admin_review_ktp(uuid, public.ktp_status_type, text)
  FROM service_role;

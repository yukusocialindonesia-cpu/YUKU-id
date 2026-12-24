REVOKE ALL ON FUNCTION public.admin_review_qris_payment(uuid, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_qris_payment(uuid, boolean, text, text) TO authenticated;

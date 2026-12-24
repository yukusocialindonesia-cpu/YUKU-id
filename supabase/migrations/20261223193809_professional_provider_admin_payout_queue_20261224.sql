CREATE OR REPLACE FUNCTION public.admin_list_professional_provider_payouts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin Finance yang dapat melihat pencairan Profesional.' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC, q.id), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT
      r.id, r.payout_number, r.provider_user_id, r.amount,
      r.bank_name, r.bank_account_number, r.bank_account_holder_name,
      r.payout_status, r.rejection_reason, r.payout_provider_ref,
      r.processed_at, r.paid_at, r.created_at,
      p.display_name AS provider_display_name,
      p.city AS provider_city
    FROM public.professional_provider_payout_requests r
    JOIN public.professional_provider_profiles p ON p.user_id = r.provider_user_id
    ORDER BY r.created_at DESC, r.id
    LIMIT 100
  ) q;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_professional_provider_payouts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_professional_provider_payouts() TO authenticated;

COMMENT ON FUNCTION public.admin_list_professional_provider_payouts() IS
  'Finance-admin-only read queue for Professional provider payout requests; exposes bank destination details only after has_admin_permission(finance).';

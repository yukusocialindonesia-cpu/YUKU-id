CREATE OR REPLACE FUNCTION public.get_my_professional_project_orders()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Login diperlukan.' USING ERRCODE='28000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.account_status::text='active') THEN
    RAISE EXCEPTION 'Akun tidak aktif.' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',o.id,'customer_id',o.customer_id,'provider_id',o.provider_id,
    'customer_brief',o.customer_brief,'agreed_amount',o.agreed_amount,
    'project_deliverables',o.project_deliverables,'included_revisions',o.included_revisions,
    'acceptance_criteria',o.acceptance_criteria,'status',o.status,
    'customer_response_deadline',o.customer_response_deadline,'created_at',o.created_at,
    'fixed_order',CASE WHEN f.project_order_id IS NULL THEN NULL ELSE jsonb_build_object(
      'pricing_unit',f.pricing_unit,'units',f.units,'rate_amount',f.rate_amount,
      'start_at',f.start_at,'end_at',f.end_at,'timezone',f.timezone
    ) END,
    'payment',CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id',p.id,'status',p.status,'amount',p.amount,
      'proof_storage_path',CASE WHEN o.customer_id=auth.uid() THEN p.proof_storage_path ELSE NULL END,
      'admin_note',CASE WHEN o.customer_id=auth.uid() AND p.status='rejected' THEN p.admin_note ELSE NULL END
    ) END,
    'latest_deliverable',(SELECT jsonb_build_object(
      'id',d.id,'version',d.version,'provider_note',d.provider_note,
      'evidence_paths',d.evidence_paths,'status',d.status,
      'customer_feedback',d.customer_feedback,'submitted_at',d.submitted_at
    ) FROM public.professional_project_order_deliverables d
      WHERE d.project_order_id=o.id ORDER BY d.version DESC LIMIT 1)
  ) ORDER BY o.created_at DESC),'[]'::jsonb)
  INTO v_result
  FROM public.professional_project_orders o
  LEFT JOIN public.professional_project_order_payments p ON p.project_order_id=o.id
  LEFT JOIN public.professional_fixed_price_orders f ON f.project_order_id=o.id
  WHERE o.customer_id=auth.uid() OR o.provider_id=auth.uid();
  RETURN v_result;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_my_professional_project_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_professional_project_orders() TO authenticated;
DO $migration$
BEGIN
  IF to_regprocedure('public.create_professional_fixed_price_order(uuid,timestamp with time zone,integer,text,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.create_professional_fixed_price_order(uuid, timestamptz, integer, text, text) TO authenticated;
    REVOKE EXECUTE ON FUNCTION public.create_professional_fixed_price_order(uuid, timestamptz, integer, text, text) FROM PUBLIC, anon;
  END IF;
END
$migration$;

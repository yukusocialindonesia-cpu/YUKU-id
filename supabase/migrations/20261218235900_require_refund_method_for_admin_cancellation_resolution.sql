-- Require an explicit refund route for retained-amount refunds decided by Finance.
-- Keep the existing, fully guarded implementation as a private implementation detail.
ALTER FUNCTION public.admin_resolve_customer_cancellation_case(
  uuid, text, text, text, timestamp with time zone
) RENAME TO admin_resolve_customer_cancellation_case_legacy;

REVOKE EXECUTE ON FUNCTION public.admin_resolve_customer_cancellation_case_legacy(
  uuid, text, text, text, timestamp with time zone
) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.admin_resolve_customer_cancellation_case(
  p_case_id uuid,
  p_decision text,
  p_admin_notes text,
  p_provider_refund_id text DEFAULT NULL,
  p_hold_until timestamp with time zone DEFAULT NULL,
  p_refund_method text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
  v_updated_rows integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin/Finance YUKU yang dapat memutuskan kasus ini.';
  END IF;

  IF p_decision = 'refund_customer'
     AND (p_refund_method IS NULL OR p_refund_method NOT IN ('bank_transfer', 'payment_provider')) THEN
    RAISE EXCEPTION 'Metode pengembalian dana wajib dipilih.';
  END IF;

  -- The legacy implementation performs all existing case/payment/ledger checks.
  -- Any failure below rolls back its writes because this wrapper is one transaction.
  v_result := public.admin_resolve_customer_cancellation_case_legacy(
    p_case_id,
    p_decision,
    p_admin_notes,
    p_provider_refund_id,
    p_hold_until
  );

  IF p_decision = 'refund_customer' THEN
    UPDATE public.refunds r
    SET refund_method = p_refund_method
    FROM public.customer_cancellation_cases c
    WHERE c.id = p_case_id
      AND r.booking_id = c.booking_id
      AND r.provider_refund_id = NULLIF(trim(COALESCE(p_provider_refund_id, '')), '')
      AND r.status = 'processed'::public.refund_status_type;

    GET DIAGNOSTICS v_updated_rows = ROW_COUNT;
    IF v_updated_rows <> 1 THEN
      RAISE EXCEPTION 'Metode refund tidak dapat dikaitkan secara pasti dengan satu transaksi refund. Perubahan dibatalkan.';
    END IF;
  END IF;

  RETURN v_result;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_resolve_customer_cancellation_case(
  uuid, text, text, text, timestamp with time zone, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_customer_cancellation_case(
  uuid, text, text, text, timestamp with time zone, text
) TO authenticated;

NOTIFY pgrst, 'reload schema';

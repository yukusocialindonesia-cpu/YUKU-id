ALTER TABLE public.refunds ADD COLUMN IF NOT EXISTS refund_method text;
ALTER TABLE public.refunds DROP CONSTRAINT IF EXISTS refunds_refund_method_check;
ALTER TABLE public.refunds ADD CONSTRAINT refunds_refund_method_check
  CHECK (refund_method IS NULL OR refund_method IN ('bank_transfer', 'payment_provider'));

CREATE OR REPLACE FUNCTION public.admin_process_refund_with_method(
  p_refund_id uuid,
  p_new_status public.refund_status_type,
  p_provider_refund_id text DEFAULT NULL,
  p_admin_notes text DEFAULT NULL,
  p_refund_method text DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('finance') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin/Finance YUKU yang dapat memproses refund.';
  END IF;
  IF p_refund_method IS NULL OR p_refund_method NOT IN ('bank_transfer', 'payment_provider') THEN
    RAISE EXCEPTION 'Metode pengembalian dana wajib dipilih.';
  END IF;
  UPDATE public.refunds SET refund_method = p_refund_method
  WHERE id = p_refund_id
    AND status IN ('requested'::public.refund_status_type, 'approved'::public.refund_status_type);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permintaan refund tidak ditemukan atau sudah diproses.';
  END IF;
  RETURN public.admin_process_refund(p_refund_id, p_new_status, p_provider_refund_id, p_admin_notes);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_process_refund_with_method(uuid, public.refund_status_type, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_process_refund_with_method(uuid, public.refund_status_type, text, text, text) TO authenticated;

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

-- Customer refund destination details. Raw account data is restricted by RLS
-- to the owning customer and Finance administrators only.
CREATE TABLE IF NOT EXISTS public.refund_destination_details (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_id uuid NOT NULL UNIQUE REFERENCES public.refunds(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  destination_type text NOT NULL CHECK (destination_type IN ('bank_transfer', 'original_payment_method')),
  bank_name text,
  account_holder_name text,
  account_number text,
  provider_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT refund_destination_details_valid_destination CHECK (
    (destination_type = 'bank_transfer'
      AND nullif(trim(bank_name), '') IS NOT NULL
      AND nullif(trim(account_holder_name), '') IS NOT NULL
      AND account_number IS NOT NULL
      AND account_number ~ '^[0-9]{6,30}
      AND provider_name IS NULL)
    OR
    (destination_type = 'original_payment_method'
      AND nullif(trim(provider_name), '') IS NOT NULL
      AND bank_name IS NULL AND account_holder_name IS NULL AND account_number IS NULL)
  )
);

ALTER TABLE public.refund_destination_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_destination_details FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.refund_destination_details FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.refund_destination_details TO authenticated;

DROP POLICY IF EXISTS refund_destination_customer_select ON public.refund_destination_details;
CREATE POLICY refund_destination_customer_select ON public.refund_destination_details
  FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()) OR public.has_admin_permission('finance'));

DROP POLICY IF EXISTS refund_destination_customer_insert ON public.refund_destination_details;
CREATE POLICY refund_destination_customer_insert ON public.refund_destination_details
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.refunds r
      WHERE r.id = refund_id AND r.customer_id = (SELECT auth.uid())
        AND r.status IN ('requested'::public.refund_status_type, 'approved'::public.refund_status_type))
  );

DROP POLICY IF EXISTS refund_destination_customer_update ON public.refund_destination_details;
CREATE POLICY refund_destination_customer_update ON public.refund_destination_details
  FOR UPDATE TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.refunds r
      WHERE r.id = refund_id AND r.customer_id = (SELECT auth.uid())
        AND r.status IN ('requested'::public.refund_status_type, 'approved'::public.refund_status_type))
  )
  WITH CHECK (
    customer_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.refunds r
      WHERE r.id = refund_id AND r.customer_id = (SELECT auth.uid())
        AND r.status IN ('requested'::public.refund_status_type, 'approved'::public.refund_status_type))
  );

      AND provider_name IS NULL)
    OR
    (destination_type = 'original_payment_method'
      AND nullif(trim(provider_name), '') IS NOT NULL
      AND bank_name IS NULL AND account_holder_name IS NULL AND account_number IS NULL)
  )
);

ALTER TABLE public.refund_destination_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_destination_details FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.refund_destination_details FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.refund_destination_details TO authenticated;

DROP POLICY IF EXISTS refund_destination_customer_select ON public.refund_destination_details;
CREATE POLICY refund_destination_customer_select ON public.refund_destination_details
  FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()) OR public.has_admin_permission('finance'));

DROP POLICY IF EXISTS refund_destination_customer_insert ON public.refund_destination_details;
CREATE POLICY refund_destination_customer_insert ON public.refund_destination_details
  FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.refunds r
      WHERE r.id = refund_id AND r.customer_id = (SELECT auth.uid())
        AND r.status IN ('requested'::public.refund_status_type, 'approved'::public.refund_status_type))
  );

DROP POLICY IF EXISTS refund_destination_customer_update ON public.refund_destination_details;
CREATE POLICY refund_destination_customer_update ON public.refund_destination_details
  FOR UPDATE TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.refunds r
      WHERE r.id = refund_id AND r.customer_id = (SELECT auth.uid())
        AND r.status IN ('requested'::public.refund_status_type, 'approved'::public.refund_status_type))
  )
  WITH CHECK (
    customer_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.refunds r
      WHERE r.id = refund_id AND r.customer_id = (SELECT auth.uid())
        AND r.status IN ('requested'::public.refund_status_type, 'approved'::public.refund_status_type))
  );

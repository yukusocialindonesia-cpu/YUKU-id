-- Keep Merchant website URLs consistent between the Owner RPC and the database constraint.
-- The existing constraint was installed NOT VALID; validate it after confirming existing rows comply.

ALTER TABLE public.merchant_businesses
  VALIDATE CONSTRAINT merchant_businesses_website_http_check;

CREATE OR REPLACE FUNCTION public.update_merchant_business_profile(
  p_business_id uuid,
  p_business_name text,
  p_description text DEFAULT NULL::text,
  p_business_category text DEFAULT NULL::text,
  p_public_phone text DEFAULT NULL::text,
  p_website_url text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_previous_status text;
  v_website_url text := nullif(trim(p_website_url), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING errcode = '28000';
  END IF;
  IF NOT private.has_merchant_business_access(p_business_id, ARRAY['owner']::text[]) THEN
    RAISE EXCEPTION 'Only the business owner can edit business identity' USING errcode = '42501';
  END IF;
  IF p_business_name IS NULL OR char_length(trim(p_business_name)) NOT BETWEEN 2 AND 120
     OR (p_description IS NOT NULL AND char_length(p_description) > 2000)
     OR (p_business_category IS NOT NULL AND char_length(p_business_category) > 80)
     OR (p_public_phone IS NOT NULL AND char_length(p_public_phone) > 40)
     OR (v_website_url IS NOT NULL AND (
       char_length(v_website_url) > 500
       OR v_website_url !~* '^https?://[^[:space:]]+$'
     )) THEN
    RAISE EXCEPTION 'Data bisnis tidak valid. Website harus menggunakan URL http:// atau https:// yang sah.' USING errcode = '22023';
  END IF;

  SELECT mb.review_status INTO v_previous_status
    FROM public.merchant_businesses mb
   WHERE mb.id = p_business_id
     AND mb.review_status IN ('draft','needs_revision','approved')
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business profile cannot be edited while review is pending or business is rejected/suspended' USING errcode = '55000';
  END IF;

  UPDATE public.merchant_businesses
     SET business_name = trim(p_business_name),
         description = nullif(trim(p_description), ''),
         business_category = nullif(trim(p_business_category), ''),
         public_phone = nullif(trim(p_public_phone), ''),
         website_url = v_website_url,
         review_status = CASE WHEN v_previous_status = 'approved' THEN 'needs_revision' ELSE v_previous_status END,
         updated_at = now()
   WHERE id = p_business_id;

  IF v_previous_status = 'approved' THEN
    INSERT INTO public.merchant_business_review_history (
      business_id,from_status,to_status,decision_note,actor_user_id,actor_role
    ) VALUES (
      p_business_id,'approved','needs_revision',
      'Perubahan profil bisnis memerlukan pemeriksaan ulang.',
      auth.uid(),'owner'
    );
  END IF;
  RETURN true;
END;
$function$;

-- Keep fixed-price Professional checkout closed until the complete shared
-- booking, Customer history, payment, escrow, refund and provider flows pass.
-- The RPC may not exist yet in a clean replay; later migrations restore it
-- after the complete order lifecycle is available.
DO $migration$
BEGIN
  IF to_regprocedure('public.create_professional_fixed_price_order(uuid,timestamp with time zone,integer,text,text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.create_professional_fixed_price_order(uuid, timestamptz, integer, text, text)
      FROM PUBLIC, anon, authenticated;
  END IF;
END
$migration$;

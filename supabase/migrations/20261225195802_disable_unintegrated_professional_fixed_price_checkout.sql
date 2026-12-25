-- Keep fixed-price Professional checkout closed until the complete shared
-- booking, Customer history, payment, escrow, refund and provider flows pass.
REVOKE EXECUTE ON FUNCTION public.create_professional_fixed_price_order(uuid, timestamptz, integer, text, text)
  FROM PUBLIC, anon, authenticated;

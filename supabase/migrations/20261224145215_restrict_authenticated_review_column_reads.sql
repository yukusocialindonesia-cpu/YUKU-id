-- Authenticated users need review metadata for their Booking History,
-- but customer_id is not part of the client read model. RLS still controls rows.
REVOKE SELECT ON TABLE public.reviews FROM authenticated;

GRANT SELECT (
  id,
  booking_id,
  talent_id,
  rating,
  review_text,
  is_visible,
  created_at
) ON TABLE public.reviews TO authenticated;

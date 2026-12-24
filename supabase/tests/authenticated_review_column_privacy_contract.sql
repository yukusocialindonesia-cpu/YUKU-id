-- Authenticated Booking History may read review metadata, but must not
-- enumerate the review author's customer UUID.
DO $$
BEGIN
  IF has_table_privilege('authenticated', 'public.reviews', 'select') THEN
    RAISE EXCEPTION 'authenticated must not have table-level SELECT on reviews';
  END IF;
  IF has_column_privilege('authenticated', 'public.reviews', 'customer_id', 'select') THEN
    RAISE EXCEPTION 'authenticated must not read reviews.customer_id';
  END IF;
  IF has_column_privilege('authenticated', 'public.reviews', 'booking_id', 'select') IS NOT TRUE THEN
    RAISE EXCEPTION 'authenticated Booking History must retain reviews.booking_id';
  END IF;
  IF has_column_privilege('authenticated', 'public.reviews', 'rating', 'select') IS NOT TRUE
     OR has_column_privilege('authenticated', 'public.reviews', 'review_text', 'select') IS NOT TRUE THEN
    RAISE EXCEPTION 'authenticated Booking History must retain review content and rating';
  END IF;
  IF has_column_privilege('authenticated', 'public.reviews', 'customer_id', 'insert') IS NOT TRUE THEN
    RAISE EXCEPTION 'authenticated review submission must retain customer_id insert access';
  END IF;
  IF has_table_privilege('anon', 'public.reviews', 'select')
     OR has_column_privilege('anon', 'public.reviews', 'customer_id', 'select') THEN
    RAISE EXCEPTION 'anonymous review table access must remain closed';
  END IF;
END;
$$;

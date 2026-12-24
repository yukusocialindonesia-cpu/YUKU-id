-- Versioned kind-aware operational booking reader for Booking-permission Admins.
-- Keep get_admin_bookings() unchanged for older clients.
BEGIN;

CREATE OR REPLACE FUNCTION public.get_admin_bookings_v2()
RETURNS TABLE (
  id uuid,
  booking_code varchar,
  customer_id uuid,
  talent_id uuid,
  booking_mode text,
  start_time timestamptz,
  duration_hours numeric,
  meeting_location_name varchar,
  status text,
  created_at timestamptz,
  customer_name varchar,
  talent_name varchar,
  booking_kind text,
  professional_service_title_snapshot text,
  professional_pricing_unit_snapshot text,
  professional_quantity_snapshot numeric,
  professional_delivery_mode_snapshot text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_admin_permission('booking') THEN
    RAISE EXCEPTION 'Akses ditolak: izin Booking diperlukan.';
  END IF;

  RETURN QUERY
  SELECT
    b.id,
    b.booking_code,
    b.customer_id,
    b.talent_id,
    b.booking_mode::text,
    b.start_time,
    b.duration_hours,
    b.meeting_location_name,
    b.status::text,
    b.created_at,
    cp.display_name,
    COALESCE(tp.display_name, pp.display_name),
    b.booking_kind,
    b.professional_service_title_snapshot,
    b.professional_pricing_unit_snapshot,
    b.professional_quantity_snapshot,
    b.professional_delivery_mode_snapshot
  FROM public.bookings AS b
  LEFT JOIN public.customer_profiles AS cp ON cp.id = b.customer_id
  LEFT JOIN public.talent_profiles AS tp ON tp.id = b.talent_id
  LEFT JOIN public.professional_provider_profiles AS pp
    ON pp.user_id = b.professional_provider_user_id_snapshot
  ORDER BY b.created_at DESC, b.id DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_admin_bookings_v2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_bookings_v2() TO authenticated;

COMMIT;

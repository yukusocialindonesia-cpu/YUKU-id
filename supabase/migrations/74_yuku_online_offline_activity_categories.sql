-- YUKU: explicit online/offline activity taxonomy and server-side booking mode guard.
-- Keep legacy inactive categories untouched for historical references.

UPDATE public.activity_categories
SET title = 'Olahraga & Hobi',
    description = 'Teman untuk olahraga santai dan melakukan hobi bersama secara langsung. Bukan pelatih atau instruktur profesional.',
    icon_name = 'Users',
    examples = ARRAY[
      'Badminton atau jogging santai',
      'Bersepeda dan aktivitas luar ruang',
      'Board games dan hobi kreatif',
      'Memancing atau aktivitas komunitas'
    ]::text[],
    is_online_available = FALSE,
    is_offline_available = TRUE,
    is_active = TRUE
WHERE id = 'aktivitas-sosial';

INSERT INTO public.activity_categories (
  id, title, description, icon_name, examples,
  is_online_available, is_offline_available, is_active
) VALUES (
  'game-online-mabar',
  'Game Online & Mabar',
  'Teman bermain game online bersama melalui internet, termasuk mabar santai dan menemani sesi gaming.',
  'Gamepad2',
  ARRAY[
    'Mabar game mobile atau PC',
    'Teman push rank',
    'Co-op dan multiplayer games',
    'Menemani sesi gaming online'
  ]::text[],
  TRUE,
  FALSE,
  TRUE
)
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon_name = EXCLUDED.icon_name,
  examples = EXCLUDED.examples,
  is_online_available = EXCLUDED.is_online_available,
  is_offline_available = EXCLUDED.is_offline_available,
  is_active = TRUE;

-- Enforce category availability in the trusted booking RPC as well as in the UI.
CREATE OR REPLACE FUNCTION public.create_booking_for_service(
  p_service_id uuid,
  p_booking_mode public.booking_mode_type,
  p_start_time timestamp with time zone,
  p_duration_hours numeric,
  p_meeting_location_name text,
  p_meeting_location_address text DEFAULT NULL::text
)
RETURNS SETOF public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_service public.talent_services%ROWTYPE;
  v_category_allows_mode boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_service_id IS NULL THEN
    RAISE EXCEPTION 'A specific Social Experience service is required';
  END IF;

  SELECT ts.* INTO v_service
  FROM public.talent_services ts
  WHERE ts.id = p_service_id
  FOR SHARE;

  IF NOT FOUND
     OR v_service.approval_status IS DISTINCT FROM 'approved'
     OR v_service.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Selected Social Experience service is not available';
  END IF;

  SELECT CASE
    WHEN p_booking_mode = 'online'::public.booking_mode_type THEN ac.is_online_available
    WHEN p_booking_mode = 'offline'::public.booking_mode_type THEN ac.is_offline_available
    ELSE FALSE
  END
  INTO v_category_allows_mode
  FROM public.activity_categories ac
  WHERE ac.id = v_service.activity_category_id
    AND ac.is_active IS TRUE;

  IF COALESCE(v_category_allows_mode, FALSE) IS NOT TRUE THEN
    RAISE EXCEPTION 'Kategori ini tidak tersedia untuk mode booking yang dipilih';
  END IF;

  PERFORM pg_catalog.set_config('yuku.booking_service_id', p_service_id::TEXT, TRUE);

  RETURN QUERY
  SELECT *
  FROM public.create_booking(
    v_service.talent_id,
    v_service.activity_category_id,
    p_booking_mode,
    p_start_time,
    p_duration_hours,
    p_meeting_location_name,
    p_meeting_location_address
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_booking_for_service(uuid, public.booking_mode_type, timestamptz, numeric, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_booking_for_service(uuid, public.booking_mode_type, timestamptz, numeric, text, text) TO authenticated;

-- Simplify the Social Experience taxonomy to six clear customer-facing categories.
-- Keep legacy category rows for historical booking references; move only current service rows.
-- Allow a Talent to publish multiple distinct services under one category.

ALTER TABLE public.talent_services
  DROP CONSTRAINT IF EXISTS uq_talent_activity;

INSERT INTO public.activity_categories (
  id, title, description, icon_name, examples, is_online_available, is_active
) VALUES
  (
    'jalan-wisata',
    'Jalan-Jalan & Wisata',
    'Teman untuk jalan santai, city walk, rekreasi, dan mengunjungi tempat wisata bersama. Bukan pemandu wisata profesional.',
    'MapPin',
    ARRAY['City walk dan eksplorasi kota', 'Menemani rekreasi', 'Mengunjungi tempat wisata', 'Jalan santai bersama']::text[],
    FALSE,
    TRUE
  ),
  (
    'belanja-lifestyle',
    'Belanja & Lifestyle',
    'Teman untuk berbelanja, mencari kebutuhan, melihat-lihat produk, dan aktivitas lifestyle bersama.',
    'ShoppingBag',
    ARRAY['Menemani belanja di mall', 'Thrifting dan window shopping', 'Menemani mencari kebutuhan', 'Mengunjungi pameran lifestyle']::text[],
    FALSE,
    TRUE
  )
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon_name = EXCLUDED.icon_name,
  examples = EXCLUDED.examples,
  is_online_available = EXCLUDED.is_online_available,
  is_active = TRUE;

-- Preserve the original category rows for past booking history.
-- Existing combined Jalan-Jalan & Belanja services are carried into Belanja & Lifestyle,
-- existing movie/concert services are grouped under Olahraga, Hobi & Hiburan.
UPDATE public.talent_services
SET activity_category_id = 'belanja-lifestyle'
WHERE activity_category_id = 'jalan-belanja';

UPDATE public.talent_services
SET activity_category_id = 'aktivitas-sosial'
WHERE activity_category_id = 'nonton-film';

UPDATE public.activity_categories
SET title = 'Olahraga, Hobi & Hiburan',
    description = 'Teman untuk olahraga santai, melakukan hobi, bermain game, menonton film, dan menikmati hiburan bersama. Bukan pelatih atau instruktur profesional.',
    icon_name = 'Users',
    examples = ARRAY[
      'Badminton atau jogging santai',
      'Bersepeda dan aktivitas luar ruang',
      'Board games dan bermain game',
      'Menonton film, konser, atau pertunjukan'
    ]::text[],
    is_active = TRUE
WHERE id = 'aktivitas-sosial';

UPDATE public.activity_categories
SET title = 'Teman Mengobrol',
    description = 'Teman bertukar cerita melalui chat atau voice call, mendengarkan dengan ramah, dan mengobrol santai.',
    examples = ARRAY[
      'Teman ngobrol santai',
      'Teman curhat',
      'Diskusi buku atau film',
      'Teman voice call'
    ]::text[],
    is_active = TRUE
WHERE id = 'ngobrol-online';

UPDATE public.activity_categories
SET title = 'Ngopi & Makan Bersama',
    description = 'Teman untuk kulineran, ngopi, brunch, dan makan bersama.',
    examples = ARRAY[
      'Ngopi di kafe',
      'Makan siang atau malam',
      'Kulineran',
      'Cafe hopping'
    ]::text[],
    is_active = TRUE
WHERE id = 'ngopi-makan';

UPDATE public.activity_categories
SET title = 'Menghadiri Acara',
    description = 'Teman untuk menghadiri kondangan, wisuda, gathering, konser, seminar, dan acara sosial.',
    is_active = TRUE
WHERE id = 'hadir-acara';

UPDATE public.activity_categories
SET is_active = FALSE
WHERE id IN ('jalan-belanja', 'nonton-film');

-- Rebuild the custom service request RPC without the old one-service-per-category restriction.
CREATE OR REPLACE FUNCTION public.request_talent_service_custom(
  p_activity_category_id character varying,
  p_custom_title character varying,
  p_custom_description character varying,
  p_custom_rate_override bigint DEFAULT NULL::bigint
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role = 'talent'::public.user_role_type
  ) THEN
    RAISE EXCEPTION 'Hanya akun Talent yang dapat mengajukan layanan';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.talent_profiles tp WHERE tp.id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Profil Talent belum tersedia';
  END IF;

  IF p_activity_category_id IS NULL OR trim(p_activity_category_id) = '' THEN
    RAISE EXCEPTION 'Kategori layanan wajib dipilih';
  END IF;

  IF char_length(trim(COALESCE(p_custom_title, ''))) NOT BETWEEN 3 AND 80 THEN
    RAISE EXCEPTION 'Nama layanan harus 3–80 karakter';
  END IF;

  IF char_length(trim(COALESCE(p_custom_description, ''))) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'Deskripsi layanan harus 10–500 karakter';
  END IF;

  IF p_custom_rate_override IS NOT NULL THEN
    RAISE EXCEPTION 'Tarif layanan mengikuti satu tarif per jam pada profil Talent';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.activity_categories ac
    WHERE ac.id = p_activity_category_id AND ac.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Kategori layanan tidak tersedia';
  END IF;

  INSERT INTO public.talent_services (
    talent_id,
    activity_category_id,
    custom_title,
    custom_description,
    custom_rate_override,
    approval_status,
    is_active
  ) VALUES (
    auth.uid(),
    p_activity_category_id,
    trim(p_custom_title),
    trim(p_custom_description),
    NULL,
    'pending',
    TRUE
  )
  RETURNING id INTO v_id;

  INSERT INTO public.talent_service_change_log (
    talent_service_id,
    talent_id,
    changed_by,
    change_type,
    old_value,
    new_value
  ) VALUES (
    v_id,
    auth.uid(),
    auth.uid(),
    'submitted',
    jsonb_build_object('approval_status', 'new'),
    jsonb_build_object(
      'approval_status', 'pending',
      'activity_category_id', p_activity_category_id,
      'custom_title', trim(p_custom_title),
      'custom_description', trim(p_custom_description)
    )
  );

  RETURN v_id;
END;
$function$;


-- One hourly rate per Talent applies to every activity category and service.
-- Keep the legacy online rate column for older app versions, but synchronize it.
ALTER TABLE public.talent_profiles
  ADD COLUMN IF NOT EXISTS minimum_booking_hours INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.talent_profiles
  DROP CONSTRAINT IF EXISTS talent_profiles_minimum_booking_hours_check;

ALTER TABLE public.talent_profiles
  ADD CONSTRAINT talent_profiles_minimum_booking_hours_check
  CHECK (minimum_booking_hours BETWEEN 1 AND 23);

UPDATE public.talent_profiles
SET online_chat_rate = hourly_rate
WHERE online_chat_rate IS DISTINCT FROM hourly_rate;

-- Keep the legacy online-rate column synchronized so older booking code uses the same price.
CREATE OR REPLACE FUNCTION public.sync_talent_single_hourly_rate()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  NEW.online_chat_rate := NEW.hourly_rate;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_talent_single_hourly_rate ON public.talent_profiles;
CREATE TRIGGER trg_sync_talent_single_hourly_rate
BEFORE INSERT OR UPDATE OF hourly_rate, online_chat_rate
ON public.talent_profiles
FOR EACH ROW
EXECUTE FUNCTION public.sync_talent_single_hourly_rate();

-- Existing service-level overrides are retired; historical bookings retain their snapshots.
UPDATE public.talent_services
SET custom_rate_override = NULL
WHERE custom_rate_override IS NOT NULL;

-- Enforce the Talent's chosen minimum on the database, not only in the booking form.
CREATE OR REPLACE FUNCTION public.enforce_talent_minimum_booking_hours()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_minimum_hours INTEGER;
BEGIN
  SELECT tp.minimum_booking_hours
  INTO v_minimum_hours
  FROM public.talent_profiles tp
  WHERE tp.id = NEW.talent_id;

  IF FOUND AND NEW.duration_hours < COALESCE(v_minimum_hours, 1) THEN
    RAISE EXCEPTION 'Minimal durasi pemesanan Talent ini adalah % jam', COALESCE(v_minimum_hours, 1);
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_enforce_talent_minimum_booking_hours ON public.bookings;
CREATE TRIGGER trg_enforce_talent_minimum_booking_hours
BEFORE INSERT OR UPDATE OF talent_id, duration_hours
ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_talent_minimum_booking_hours();

-- Preserve the existing RPC contract for older clients, but disallow service-specific pricing.
CREATE OR REPLACE FUNCTION public.update_own_talent_service(
  p_service_id uuid,
  p_is_active boolean DEFAULT NULL::boolean,
  p_custom_rate_override bigint DEFAULT NULL::bigint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_row public.talent_services%ROWTYPE;
  v_change_type TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role = 'talent'::public.user_role_type
  ) THEN RAISE EXCEPTION 'Hanya akun Talent yang dapat mengubah layanan'; END IF;
  IF p_custom_rate_override IS NOT NULL THEN
    RAISE EXCEPTION 'Tarif layanan mengikuti satu tarif per jam pada profil Talent';
  END IF;
  IF p_is_active IS NULL THEN RAISE EXCEPTION 'Tidak ada perubahan layanan yang dikirim'; END IF;

  SELECT * INTO v_row
  FROM public.talent_services
  WHERE id = p_service_id AND talent_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Layanan tidak ditemukan'; END IF;
  IF v_row.approval_status <> 'approved' THEN
    RAISE EXCEPTION 'Hanya layanan yang sudah disetujui Admin yang dapat diubah';
  END IF;

  v_change_type := CASE WHEN p_is_active THEN 'activated' ELSE 'deactivated' END;
  UPDATE public.talent_services
  SET is_active = p_is_active, updated_at = NOW()
  WHERE id = p_service_id;

  INSERT INTO public.talent_service_change_log(
    talent_service_id, talent_id, changed_by, change_type, old_value, new_value
  ) VALUES (
    v_row.id, v_row.talent_id, auth.uid(), v_change_type,
    jsonb_build_object('is_active', v_row.is_active),
    jsonb_build_object('is_active', p_is_active)
  );
END;
$function$;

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
-- Existing combined Jalan-Jalan & Belanja services are carried into Jalan-Jalan & Wisata;
-- existing movie/concert services are grouped under Olahraga, Hobi & Hiburan.
UPDATE public.talent_services
SET activity_category_id = 'jalan-wisata',
    updated_at = NOW()
WHERE activity_category_id = 'jalan-belanja';

UPDATE public.talent_services
SET activity_category_id = 'aktivitas-sosial',
    updated_at = NOW()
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

  IF p_custom_rate_override IS NOT NULL AND p_custom_rate_override < 50000 THEN
    RAISE EXCEPTION 'Tarif khusus minimal Rp50.000';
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
    p_custom_rate_override,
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

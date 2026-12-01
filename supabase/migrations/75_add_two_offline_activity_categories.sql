-- Add two Offline (IRL)-only YUKU activity categories.
-- Keep the IDs and availability flags aligned with public.activity_categories.

INSERT INTO public.activity_categories (
  id, title, description, icon_name, examples,
  is_online_available, is_offline_available, is_active
) VALUES
(
  'belajar-produktivitas',
  'Belajar & Produktivitas',
  'Teman untuk belajar, mengerjakan tugas, berdiskusi, dan bekerja bersama secara langsung.',
  'BookOpen',
  ARRAY[
    'Belajar bersama',
    'Mengerjakan tugas bersama',
    'Coworking atau kerja bersama',
    'Diskusi dan bertukar ide langsung'
  ]::text[],
  FALSE, TRUE, TRUE
),
(
  'kreatif-konten',
  'Kreatif & Konten',
  'Teman untuk membuat foto, video, dan konten kreatif bersama secara langsung.',
  'Camera',
  ARRAY[
    'Foto dan video bersama',
    'Membuat konten di lokasi',
    'Teman produksi podcast',
    'Brainstorming ide kreatif'
  ]::text[],
  FALSE, TRUE, TRUE
)
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  icon_name = EXCLUDED.icon_name,
  examples = EXCLUDED.examples,
  is_online_available = FALSE,
  is_offline_available = TRUE,
  is_active = TRUE;

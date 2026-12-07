-- Admin-editable Android homepage hero appearance and copy.
-- Separate from hero_slides (campaign banners) and site logo branding.
alter table public.site_branding
  add column if not exists home_bg_mode text not null default 'color'
    check (home_bg_mode in ('color', 'image')),
  add column if not exists home_bg_color text not null default '#6819C8',
  add column if not exists home_bg_image_path text,
  add column if not exists home_bg_overlay integer not null default 48
    check (home_bg_overlay between 0 and 85),
  add column if not exists home_eyebrow text not null default 'REAL FRIENDS. REAL MOMENTS.',
  add column if not exists home_title text not null default 'Cari teman untuk setiap momen.',
  add column if not exists home_description text not null default 'Aktivitas offline dan online, dengan teman pilihan.',
  add column if not exists home_cta_text text not null default 'Mulai jelajah Teman Aktivitas',
  add column if not exists home_search_placeholder text not null default 'Cari aktivitas atau kota',
  add column if not exists home_text_color text not null default '#FFFFFF';

comment on column public.site_branding.home_bg_image_path is
  'Public branding bucket path for the Android homepage hero background; never use for private user uploads.';

-- Admin-managed first-launch welcome popup. Additive only; existing site_branding settings remain unchanged.
alter table public.site_branding
  add column if not exists welcome_popup_enabled boolean not null default false,
  add column if not exists welcome_popup_image_path text,
  add column if not exists welcome_popup_title text not null default 'Selamat datang di YUKU!',
  add column if not exists welcome_popup_description text not null default 'Temukan teman aktivitas, komunitas, dan jasa profesional dalam satu aplikasi.',
  add column if not exists welcome_popup_cta_text text not null default 'Mulai Jelajahi YUKU',
  add column if not exists welcome_popup_frequency text not null default 'once' check (welcome_popup_frequency in ('once', 'daily', 'every_open')),
  add column if not exists welcome_popup_audience text not null default 'new_install'
    check (welcome_popup_audience in ('new_install', 'everyone')),
  add column if not exists welcome_popup_platform text not null default 'both'
    check (welcome_popup_platform in ('both', 'android', 'web')),
  add column if not exists welcome_popup_starts_at timestamptz,
  add column if not exists welcome_popup_ends_at timestamptz,
  add column if not exists welcome_popup_updated_at timestamptz not null default now();

notify pgrst, 'reload schema';

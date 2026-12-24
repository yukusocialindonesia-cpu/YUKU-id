alter table public.site_branding
  add column if not exists home_bg_position text not null default 'center'
    check (home_bg_position in ('top', 'center', 'bottom'));

alter table public.site_branding
  add column if not exists home_bg_x integer not null default 50
    check (home_bg_x between 0 and 100),
  add column if not exists home_bg_y integer not null default 50
    check (home_bg_y between 0 and 100),
  add column if not exists home_bg_zoom integer not null default 100
    check (home_bg_zoom between 100 and 200);

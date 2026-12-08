-- Admin controls for Android homepage hero typography and copy placement.
alter table public.site_branding
  add column if not exists home_text_align text not null default 'left'
    check (home_text_align in ('left', 'center')),
  add column if not exists home_text_width integer not null default 420
    check (home_text_width between 240 and 520),
  add column if not exists home_title_size integer not null default 32
    check (home_title_size between 24 and 44),
  add column if not exists home_description_size integer not null default 12
    check (home_description_size between 10 and 18),
  add column if not exists home_content_offset_y integer not null default 0
    check (home_content_offset_y between -24 and 48);

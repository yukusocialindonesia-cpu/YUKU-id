-- Persist the selected homepage hero presentation.
-- Existing sites keep the legacy homepage hero until an admin explicitly switches modes.
alter table public.site_branding
  add column if not exists hero_mode text not null default 'homepage'
  check (hero_mode in ('homepage', 'slide'));

-- Refresh PostgREST's schema cache so the application can read/write the new column.
notify pgrst, 'reload schema';

create table if not exists public.yuku_native_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  error_code text,
  attempt_count integer not null default 1 check (attempt_count > 0),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (notification_id, token_hash)
);
create index if not exists idx_yuku_native_push_deliveries_user_created on public.yuku_native_push_deliveries(user_id, created_at desc);
create index if not exists idx_yuku_native_push_deliveries_status_created on public.yuku_native_push_deliveries(status, created_at desc);
alter table public.yuku_native_push_deliveries enable row level security;
alter table public.yuku_native_push_deliveries force row level security;
revoke all on public.yuku_native_push_deliveries from anon, authenticated, public;
grant all on public.yuku_native_push_deliveries to service_role;

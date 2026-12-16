-- Native Android FCM device tokens. Token values are private device identifiers.
create table if not exists public.native_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique check (length(token) between 20 and 4096),
  platform text not null default 'android' check (platform = 'android'),
  device_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists native_push_tokens_user_id_idx on public.native_push_tokens(user_id);
alter table public.native_push_tokens enable row level security;
revoke all on table public.native_push_tokens from public, anon, authenticated;
grant all on table public.native_push_tokens to service_role;
comment on table public.native_push_tokens is 'Private FCM registration tokens. Managed only by the yuku-push Edge Function.';

-- Make Web Push delivery idempotent for each notification + registered device.
-- Duplicate/retried database webhooks must not send the same OS notification twice.
create table if not exists public.yuku_push_deliveries (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  endpoint text not null,
  status text not null check (status in ('processing', 'sent', 'failed')),
  attempts integer not null default 1 check (attempts > 0),
  claim_token uuid not null,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  primary key (notification_id, endpoint)
);

alter table public.yuku_push_deliveries enable row level security;
revoke all on table public.yuku_push_deliveries from public, anon, authenticated;
grant all on table public.yuku_push_deliveries to service_role;

create index if not exists yuku_push_deliveries_status_claimed_at_idx
  on public.yuku_push_deliveries (status, claimed_at);

create or replace function public.claim_yuku_push_delivery(
  p_notification_id uuid,
  p_endpoint text,
  p_claim_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed boolean := false;
begin
  insert into public.yuku_push_deliveries (
    notification_id, endpoint, status, attempts, claim_token, claimed_at
  )
  values (
    p_notification_id, p_endpoint, 'processing', 1, p_claim_token, now()
  )
  on conflict (notification_id, endpoint) do update
    set status = 'processing',
        attempts = public.yuku_push_deliveries.attempts + 1,
        claim_token = excluded.claim_token,
        claimed_at = now(),
        last_error = null
    where public.yuku_push_deliveries.status = 'failed'
       or (
         public.yuku_push_deliveries.status = 'processing'
         and public.yuku_push_deliveries.claimed_at < now() - interval '2 minutes'
       )
  returning true into v_claimed;

  return coalesce(v_claimed, false);
end;
$$;

revoke all on function public.claim_yuku_push_delivery(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.claim_yuku_push_delivery(uuid, text, uuid) to service_role;

comment on table public.yuku_push_deliveries is
  'Private idempotency ledger for Web Push delivery; one delivery per notification and device endpoint.';

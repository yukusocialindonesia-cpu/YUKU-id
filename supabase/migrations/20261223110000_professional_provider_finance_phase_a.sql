-- Professional Provider finance foundation (Phase A).
-- Additive only: does not alter Talent payout tables or enable money movement.
-- No client INSERT/UPDATE/DELETE policies are granted; later RPCs must own writes.

create table if not exists public.professional_provider_earnings (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.professional_provider_profiles(user_id) on delete restrict,
  booking_id uuid not null references public.bookings(id) on delete restrict,
  currency text not null default 'IDR' check (currency = 'IDR'),
  gross_amount bigint not null check (gross_amount > 0),
  platform_fee_amount bigint not null check (platform_fee_amount >= 0),
  provider_share_amount bigint not null check (provider_share_amount >= 0),
  held_amount bigint not null default 0 check (held_amount >= 0),
  available_amount bigint not null default 0 check (available_amount >= 0),
  allocated_amount bigint not null default 0 check (allocated_amount >= 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  status text not null default 'held'
    check (status in ('held','available','partially_paid','paid','voided')),
  source_event_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint professional_provider_earnings_split_check
    check (gross_amount = platform_fee_amount + provider_share_amount),
  constraint professional_provider_earnings_platform_fee_check
    check (platform_fee_amount = round(gross_amount * 0.20)::bigint),
  constraint professional_provider_earnings_provider_share_check
    check (held_amount + available_amount + allocated_amount + paid_amount <= provider_share_amount)
);

create index if not exists professional_provider_earnings_owner_status_idx
  on public.professional_provider_earnings(provider_id, status, created_at desc);
create index if not exists professional_provider_earnings_booking_idx
  on public.professional_provider_earnings(booking_id);

create table if not exists public.professional_provider_payout_requests (
  id uuid primary key default gen_random_uuid(),
  payout_number text not null unique,
  provider_id uuid not null references public.professional_provider_profiles(user_id) on delete restrict,
  amount bigint not null check (amount > 0),
  currency text not null default 'IDR' check (currency = 'IDR'),
  bank_name text not null,
  bank_account_number text not null,
  bank_account_holder_name text not null,
  idempotency_key uuid not null,
  payout_status text not null default 'requested'
    check (payout_status in ('requested','processing','completed','rejected','failed','cancelled')),
  rejection_reason text,
  processed_by_admin_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider_id, idempotency_key)
);

create index if not exists professional_provider_payout_requests_owner_idx
  on public.professional_provider_payout_requests(provider_id, created_at desc);
create index if not exists professional_provider_payout_requests_admin_idx
  on public.professional_provider_payout_requests(payout_status, created_at);

create table if not exists public.professional_provider_payout_allocations (
  id uuid primary key default gen_random_uuid(),
  payout_request_id uuid not null references public.professional_provider_payout_requests(id) on delete restrict,
  earning_id uuid not null references public.professional_provider_earnings(id) on delete restrict,
  allocated_amount bigint not null check (allocated_amount > 0),
  status text not null default 'reserved'
    check (status in ('reserved','paid','released','reversed')),
  created_at timestamptz not null default now(),
  unique(payout_request_id, earning_id)
);

create index if not exists professional_provider_payout_allocations_earning_idx
  on public.professional_provider_payout_allocations(earning_id, status);

alter table public.professional_provider_earnings enable row level security;
alter table public.professional_provider_payout_requests enable row level security;
alter table public.professional_provider_payout_allocations enable row level security;

drop policy if exists professional_provider_earnings_owner_or_finance_read
  on public.professional_provider_earnings;
create policy professional_provider_earnings_owner_or_finance_read
  on public.professional_provider_earnings for select to authenticated
  using (
    auth.uid() = provider_id
    or public.has_admin_permission('finance')
  );

drop policy if exists professional_provider_payout_requests_owner_or_finance_read
  on public.professional_provider_payout_requests;
create policy professional_provider_payout_requests_owner_or_finance_read
  on public.professional_provider_payout_requests for select to authenticated
  using (
    auth.uid() = provider_id
    or public.has_admin_permission('finance')
  );

drop policy if exists professional_provider_payout_allocations_owner_or_finance_read
  on public.professional_provider_payout_allocations;
create policy professional_provider_payout_allocations_owner_or_finance_read
  on public.professional_provider_payout_allocations for select to authenticated
  using (
    exists (
      select 1
      from public.professional_provider_earnings e
      join public.professional_provider_payout_requests p
        on p.id = payout_request_id
       and p.provider_id = e.provider_id
      where e.id = earning_id
        and e.provider_id = auth.uid()
    )
    or public.has_admin_permission('finance')
  );

comment on table public.professional_provider_earnings is
  'Professional Services provider earnings; writes reserved for trusted server-side RPCs only. Not yet connected to booking settlement.';
comment on table public.professional_provider_payout_requests is
  'Professional Services payout requests; writes reserved for trusted server-side RPCs only. No payout execution is enabled by this table.';
comment on table public.professional_provider_payout_allocations is
  'Auditable allocation bridge between professional provider payout requests and their earnings.';

-- Intentionally no INSERT/UPDATE/DELETE policies and no settlement/payout RPCs in Phase A.
-- Do not mark earnings withdrawable until completion, dispute, refund and payout guards exist.

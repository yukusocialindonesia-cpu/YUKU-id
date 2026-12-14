-- Harden GPS discovery eligibility, limit repeated distance probing, and expire stale service points.
create table if not exists private.talent_gps_search_rate_limits (
  customer_id uuid primary key references public.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null default 0 check (request_count > 0),
  updated_at timestamptz not null default now()
);

revoke all on table private.talent_gps_search_rate_limits from public, anon, authenticated;

create or replace function public.find_nearest_talents(
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_limit integer default 100
)
returns table(talent_id uuid, distance_km numeric)
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_customer_id uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_request_count integer;
begin
  if v_customer_id is null then
    raise exception 'Login sebagai Customer diperlukan untuk pencarian GPS.';
  end if;

  -- Customer capability is represented by the retained customer_profiles row.
  -- Do not use the legacy primary users.role: an approved Talent may also act as Customer.
  if not exists (
    select 1
    from public.users u
    join public.customer_profiles cp on cp.id = u.id
    where u.id = v_customer_id
      and u.account_status::text = 'active'
  ) then
    raise exception 'Akun dengan akses Customer aktif diperlukan untuk pencarian GPS.';
  end if;

  if p_customer_latitude is null
    or p_customer_longitude is null
    or p_customer_latitude not between -90 and 90
    or p_customer_longitude not between -180 and 180 then
    raise exception 'Koordinat lokasi tidak valid.';
  end if;

  -- One counter per Customer, per minute. The single-row upsert is atomic under concurrency.
  v_window_start := date_trunc('minute', v_now);
  insert into private.talent_gps_search_rate_limits as current_limit
    (customer_id, window_started_at, request_count, updated_at)
  values
    (v_customer_id, v_window_start, 1, v_now)
  on conflict (customer_id) do update
    set window_started_at = case
          when current_limit.window_started_at < v_window_start then v_window_start
          else current_limit.window_started_at
        end,
        request_count = case
          when current_limit.window_started_at < v_window_start then 1
          else current_limit.request_count + 1
        end,
        updated_at = v_now
  returning request_count into v_request_count;

  if v_request_count > 30 then
    raise exception 'Terlalu banyak permintaan lokasi. Coba lagi dalam satu menit.';
  end if;

  return query
  with distances as (
    select
      loc.talent_id,
      loc.radius_km,
      6371.0 * 2 * atan2(
        sqrt(least(1.0, greatest(0.0,
          power(sin(radians(loc.latitude - p_customer_latitude) / 2), 2)
          + cos(radians(p_customer_latitude)) * cos(radians(loc.latitude))
          * power(sin(radians(loc.longitude - p_customer_longitude) / 2), 2)
        ))),
        sqrt(1.0 - least(1.0, greatest(0.0,
          power(sin(radians(loc.latitude - p_customer_latitude) / 2), 2)
          + cos(radians(p_customer_latitude)) * cos(radians(loc.latitude))
          * power(sin(radians(loc.longitude - p_customer_longitude) / 2), 2)
        )))
      ) as km
    from private.talent_service_locations loc
    join public.talent_profiles tp on tp.id = loc.talent_id
    where private.is_talent_profile_publicly_visible(tp.id) is true
      and tp.is_accepting_bookings is true
      and tp.service_mode::text in ('Offline & Online', 'Offline Only')
      and loc.is_active is true
      and loc.updated_at >= v_now - interval '90 days'
      and exists (
        select 1
        from public.talent_services ts
        join public.activity_categories ac on ac.id = ts.activity_category_id
        where ts.talent_id = tp.id
          and ts.approval_status = 'approved'
          and ts.is_active is true
          and ac.is_active is true
          and ac.is_offline_available is true
      )
  )
  select
    d.talent_id,
    -- Coarser distance buckets reduce the precision available for triangulating a private meeting point.
    round(d.km::numeric * 2) / 2
  from distances d
  where d.km <= d.radius_km
  order by d.km asc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$function$;

revoke all on function public.find_nearest_talents(double precision, double precision, integer) from public, anon;
grant execute on function public.find_nearest_talents(double precision, double precision, integer) to authenticated;

-- Toggling GPS must not refresh the location timestamp; only saving fresh coordinates does that.
create or replace function public.set_talent_location_active(p_is_active boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_user_id uuid := auth.uid();
  v_location_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
    from public.users u
    where u.id = v_user_id
      and u.role::text = 'talent'
      and u.account_status::text = 'active'
  ) then
    raise exception 'Active Talent account required';
  end if;

  select loc.updated_at
    into v_location_updated_at
  from private.talent_service_locations loc
  where loc.talent_id = v_user_id;

  if coalesce(p_is_active, false) and (
    v_location_updated_at is null
    or v_location_updated_at < clock_timestamp() - interval '90 days'
  ) then
    raise exception 'Lokasi layanan sudah kedaluwarsa. Simpan ulang dari titik publik sebelum mengaktifkan GPS.';
  end if;

  update private.talent_service_locations
  set is_active = coalesce(p_is_active, false)
  where talent_id = v_user_id;

  if not found and coalesce(p_is_active, false) then
    raise exception 'Set a service location before activating GPS';
  end if;

  return true;
end;
$function$;

revoke all on function public.set_talent_location_active(boolean) from public, anon;
grant execute on function public.set_talent_location_active(boolean) to authenticated;

-- Expose the saved timestamp only through the Talent's own authenticated RPC.
drop function if exists public.get_my_talent_service_location();
create function public.get_my_talent_service_location()
returns table(
  latitude double precision,
  longitude double precision,
  radius_km integer,
  location_label text,
  is_active boolean,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
set row_security = off
as $function$
  select loc.latitude, loc.longitude, loc.radius_km, loc.location_label, loc.is_active, loc.updated_at
  from private.talent_service_locations loc
  join public.users u on u.id = loc.talent_id
  where loc.talent_id = auth.uid()
    and u.role::text = 'talent'
    and u.account_status::text = 'active'
  limit 1;
$function$;

revoke all on function public.get_my_talent_service_location() from public, anon;
grant execute on function public.get_my_talent_service_location() to authenticated;

comment on table private.talent_gps_search_rate_limits is
  'Private per-Customer GPS distance search rate counters; direct API access is revoked.';
comment on function public.find_nearest_talents(double precision, double precision, integer) is
  'Returns approximate, rate-limited nearest bookable offline Talent only; requires an active account with Customer capability, verified public Talent eligibility, active approved offline service, and a service point refreshed within 90 days.';

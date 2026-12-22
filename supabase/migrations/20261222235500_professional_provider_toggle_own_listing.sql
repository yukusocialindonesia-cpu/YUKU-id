-- Private SECURITY DEFINER implementation with a public SECURITY INVOKER RPC wrapper.
-- No direct UPDATE privileges are granted on professional_talent_services.
create or replace function private.set_my_professional_service_active(
  p_service_id uuid,
  p_is_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_provider_id uuid := auth.uid();
  v_service public.professional_talent_services%rowtype;
begin
  if v_provider_id is null then
    raise exception 'Sesi login diperlukan.' using errcode = '28000';
  end if;

  if p_service_id is null or p_is_active is null then
    raise exception 'Layanan dan status aktif wajib diisi.' using errcode = '22023';
  end if;

  if not private.is_professional_talent_publicly_visible(v_provider_id) then
    raise exception 'Profil profesional belum memenuhi syarat tampil publik.' using errcode = '42501';
  end if;

  select * into v_service
  from public.professional_talent_services s
  where s.id = p_service_id
    and s.provider_id = v_provider_id
  for update;

  if not found then
    raise exception 'Layanan tidak ditemukan atau bukan milik akun ini.' using errcode = 'P0002';
  end if;

  if v_service.approval_status <> 'approved' then
    raise exception 'Hanya layanan yang sudah disetujui Admin yang dapat diaktifkan atau dinonaktifkan.' using errcode = '42501';
  end if;

  if p_is_active and not exists (
    select 1
    from public.professional_service_subcategories sc
    join public.professional_service_categories c on c.id = sc.category_id
    where sc.id = v_service.subcategory_id
      and sc.is_active is true
      and c.is_active is true
      and v_service.delivery_modes <@ sc.delivery_modes
  ) then
    raise exception 'Kategori atau metode layanan sudah tidak memenuhi syarat aktif.' using errcode = '42501';
  end if;

  update public.professional_talent_services
  set is_active = p_is_active,
      updated_at = now()
  where id = p_service_id
    and provider_id = v_provider_id
  returning * into v_service;

  return jsonb_build_object(
    'success', true,
    'service_id', v_service.id,
    'is_active', v_service.is_active,
    'approval_status', v_service.approval_status
  );
end;
$function$;

revoke all on function private.set_my_professional_service_active(uuid, boolean) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.set_my_professional_service_active(uuid, boolean) to authenticated;

create or replace function public.set_my_professional_service_active(
  p_service_id uuid,
  p_is_active boolean
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.set_my_professional_service_active(p_service_id, p_is_active);
$function$;

revoke all on function public.set_my_professional_service_active(uuid, boolean) from public, anon;
grant execute on function public.set_my_professional_service_active(uuid, boolean) to authenticated;

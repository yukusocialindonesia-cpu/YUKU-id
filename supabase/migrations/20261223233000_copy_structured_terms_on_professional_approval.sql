-- Preserve the established Admin verification flow while copying structured
-- listing terms from the reviewed application into the published service.
-- Prevent application approval from bypassing professional identity and profile re-review.
-- First-time provider onboarding may be approved together with its first service application.
-- A previously reviewed provider whose profile changed must pass the dedicated profile review queue.

create or replace function public.admin_review_professional_service_application(
  p_application_id uuid,
  p_decision text,
  p_admin_note text default null,
  p_verification_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_application public.professional_service_applications%rowtype;
  v_profile_complete boolean;
  v_account_status text;
  v_age_verified boolean;
  v_ktp_verified boolean;
  v_profile_review_status text;
  v_has_prior_profile_review boolean;
  v_verification_level text;
  v_allowed_modes text[];
begin
  if auth.uid() is null
     or not (public.is_super_admin() or public.has_admin_permission('talent')) then
    raise exception 'Akses admin Talent diperlukan.' using errcode = '42501';
  end if;

  if p_decision not in ('under_review','approved','rejected','needs_revision') then
    raise exception 'Keputusan pemeriksaan tidak valid.' using errcode = '22023';
  end if;

  select * into v_application
    from public.professional_service_applications
   where id = p_application_id
   for update;
  if not found then
    raise exception 'Pengajuan tidak ditemukan.' using errcode = 'P0002';
  end if;
  if v_application.status not in ('pending','under_review','needs_revision') then
    raise exception 'Pengajuan ini sudah diputuskan dan tidak dapat diproses ulang.' using errcode = '55000';
  end if;

  if v_application.credential_document_path is not null and (
    v_application.credential_document_path not like (v_application.applicant_id::text || '/%')
    or not exists (select 1 from storage.objects o
      where o.bucket_id = 'professional-service-documents'
        and o.name = v_application.credential_document_path)
  ) then
    raise exception 'Dokumen kompetensi tidak ditemukan di folder privat pemohon.' using errcode = '22023';
  end if;
  if v_application.supporting_document_path is not null and (
    v_application.supporting_document_path not like (v_application.applicant_id::text || '/%')
    or not exists (select 1 from storage.objects o
      where o.bucket_id = 'professional-service-documents'
        and o.name = v_application.supporting_document_path)
  ) then
    raise exception 'Dokumen pendukung tidak ditemukan di folder privat pemohon.' using errcode = '22023';
  end if;

  if p_decision = 'approved' then
    if char_length(trim(coalesce(p_verification_note,''))) < 20 then
      raise exception 'Catatan verifikasi wajib minimal 20 karakter sebelum layanan dipublikasikan.' using errcode = '22023';
    end if;

    -- A listing must have structured terms for its pricing unit before it can
    -- be approved and published. Legacy free-text terms are not checkout-safe.
    if v_application.pricing_unit = 'per_session'
       and (v_application.session_duration_minutes is null
         or v_application.session_duration_minutes not between 1 and 1440) then
      raise exception 'Durasi per sesi wajib diisi antara 1 sampai 1440 menit.' using errcode = '22023';
    elsif v_application.pricing_unit = 'per_day'
       and (v_application.daily_start_time is null
         or v_application.daily_end_time is null
         or v_application.daily_start_time >= v_application.daily_end_time) then
      raise exception 'Jam mulai dan selesai layanan per hari wajib diisi dengan benar.' using errcode = '22023';
    elsif v_application.pricing_unit = 'per_project'
       and (nullif(trim(coalesce(v_application.project_deliverables,'')), '') is null
         or v_application.project_included_revisions is null
         or v_application.project_included_revisions not between 0 and 100
         or v_application.project_due_days is null
         or v_application.project_due_days not between 1 and 365
         or nullif(trim(coalesce(v_application.project_acceptance_criteria,'')), '') is null) then
      raise exception 'Rincian proyek, revisi, estimasi hari, dan kriteria penerimaan wajib lengkap.' using errcode = '22023';
    end if;

    select p.is_profile_complete,
      u.account_status::text,
      u.is_verified_18 is true,
      ui.ktp_verification_status = 'verified'::public.ktp_status_type,
      p.review_status,
      sc.verification_level,
      sc.delivery_modes
    into v_profile_complete, v_account_status, v_age_verified, v_ktp_verified,
      v_profile_review_status, v_verification_level, v_allowed_modes
    from public.professional_provider_profiles p
    join public.users u on u.id = p.user_id
    join public.user_identities ui on ui.id = u.id
    join public.professional_service_subcategories sc on sc.id = v_application.subcategory_id
    join public.professional_service_categories c on c.id = sc.category_id and c.is_active = true
    where p.user_id = v_application.applicant_id
      and sc.is_active = true;

    if coalesce(v_profile_complete,false) is not true
       or coalesce(v_account_status,'') <> 'active' then
      raise exception 'Profil penyedia profesional harus lengkap dan akun harus aktif sebelum layanan dipublikasikan.' using errcode = '55000';
    end if;
    if coalesce(v_age_verified,false) is not true
       or coalesce(v_ktp_verified,false) is not true then
      raise exception 'Verifikasi usia 18+ dan KTP wajib selesai sebelum layanan profesional disetujui.' using errcode = '55000';
    end if;

    select exists (
      select 1
      from public.professional_provider_profile_review_history h
      where h.provider_id = v_application.applicant_id
    ) into v_has_prior_profile_review;

    if v_profile_review_status = 'pending_review' and v_has_prior_profile_review then
      raise exception 'Profil penyedia sedang menunggu pemeriksaan ulang. Selesaikan pemeriksaan profil melalui antrean Admin sebelum menyetujui layanan baru.' using errcode = '55000';
    end if;
    if v_profile_review_status not in ('pending_review','approved') then
      raise exception 'Profil penyedia belum disetujui untuk publikasi layanan.' using errcode = '55000';
    end if;

    if not (v_application.delivery_modes <@ coalesce(v_allowed_modes,array[]::text[])) then
      raise exception 'Metode layanan tidak lagi sesuai dengan kategori jasa.' using errcode = '22023';
    end if;
    if v_verification_level in ('credential','license')
       and v_application.credential_document_path is null then
      raise exception 'Dokumen kompetensi atau izin profesi wajib tersedia.' using errcode = '55000';
    end if;
    if v_verification_level = 'reference'
       and v_application.supporting_document_path is null then
      raise exception 'Bukti pengalaman atau referensi wajib tersedia untuk jenis jasa ini.' using errcode = '55000';
    end if;

    -- Only first-time onboarding (no prior profile review) may approve the profile here.
    if v_profile_review_status = 'pending_review' and not v_has_prior_profile_review then
      update public.professional_provider_profiles
         set review_status = 'approved',
             reviewed_by = auth.uid(),
             reviewed_at = now(),
             updated_at = now()
       where user_id = v_application.applicant_id;
    end if;

    insert into public.professional_talent_services (
      provider_id, subcategory_id, service_description, experience_years,
      service_city, delivery_modes, rate_amount, pricing_unit,
      session_duration_minutes, daily_start_time, daily_end_time,
      project_deliverables, project_included_revisions, project_due_days,
      project_acceptance_criteria, approval_status, is_active, reviewed_at
    ) values (
      v_application.applicant_id, v_application.subcategory_id,
      v_application.service_description, v_application.experience_years,
      v_application.service_city, v_application.delivery_modes,
      v_application.rate_amount, v_application.pricing_unit,
      v_application.session_duration_minutes, v_application.daily_start_time, v_application.daily_end_time,
      v_application.project_deliverables, v_application.project_included_revisions, v_application.project_due_days,
      v_application.project_acceptance_criteria, 'approved', true, now()
    )
    on conflict (provider_id, subcategory_id) do update
      set service_description = excluded.service_description,
          experience_years = excluded.experience_years,
          service_city = excluded.service_city,
          delivery_modes = excluded.delivery_modes,
          rate_amount = excluded.rate_amount,
          pricing_unit = excluded.pricing_unit,
          session_duration_minutes = excluded.session_duration_minutes,
          daily_start_time = excluded.daily_start_time,
          daily_end_time = excluded.daily_end_time,
          project_deliverables = excluded.project_deliverables,
          project_included_revisions = excluded.project_included_revisions,
          project_due_days = excluded.project_due_days,
          project_acceptance_criteria = excluded.project_acceptance_criteria,
          approval_status = 'approved',
          is_active = true,
          reviewed_at = now(),
          updated_at = now();
  end if;

  update public.professional_service_applications
     set status = p_decision,
         admin_note = nullif(trim(coalesce(p_admin_note,'')), ''),
         verification_note = case when p_decision = 'approved' then trim(p_verification_note) else verification_note end,
         verification_checked_by = case when p_decision = 'approved' then auth.uid() else verification_checked_by end,
         verification_checked_at = case when p_decision = 'approved' then now() else verification_checked_at end,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         updated_at = now()
   where id = p_application_id;

  return jsonb_build_object('success',true,'application_id',p_application_id,'status',p_decision);
end;
$function$;

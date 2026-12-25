-- Allow Professional-only applicants to submit and revise applications without
-- creating a Talent Aktivitas profile. Keep account, age, KTP, profile, taxonomy,
-- status, and private-document ownership checks enforced by RLS.

drop policy if exists professional_service_applications_owner_insert
  on public.professional_service_applications;

create policy professional_service_applications_owner_insert
  on public.professional_service_applications
  for insert to authenticated
  with check (
    applicant_id = (select auth.uid())
    and exists (
      select 1 from public.users u
      where u.id = (select auth.uid())
        and u.account_status = 'active'::public.account_status_type
        and u.is_verified_18 is true
    )
    and exists (
      select 1 from public.user_identities ui
      where ui.id = (select auth.uid())
        and ui.ktp_verification_status = 'verified'::public.ktp_status_type
    )
    and exists (
      select 1 from public.professional_provider_profiles pp
      where pp.user_id = (select auth.uid())
        and pp.is_profile_complete is true
        and pp.review_status in ('pending_review', 'approved')
    )
    and exists (
      select 1
      from public.professional_service_subcategories sc
      join public.professional_service_categories c on c.id = sc.category_id
      where sc.id = professional_service_applications.subcategory_id
        and sc.is_active is true
        and c.is_active is true
        and professional_service_applications.delivery_modes <@ sc.delivery_modes
    )
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and admin_note is null
    and verification_note is null
    and verification_checked_by is null
    and verification_checked_at is null
    and (
      credential_document_path is null
      or credential_document_path like ((select auth.uid())::text || '/%')
    )
    and (
      supporting_document_path is null
      or supporting_document_path like ((select auth.uid())::text || '/%')
    )
  );

drop policy if exists professional_service_applications_owner_revision_update
  on public.professional_service_applications;

create policy professional_service_applications_owner_revision_update
  on public.professional_service_applications
  for update to authenticated
  using (
    applicant_id = (select auth.uid())
    and status = 'needs_revision'
    and exists (
      select 1 from public.users u
      where u.id = (select auth.uid())
        and u.account_status = 'active'::public.account_status_type
        and u.is_verified_18 is true
    )
  )
  with check (
    applicant_id = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and admin_note is null
    and verification_note is null
    and verification_checked_by is null
    and verification_checked_at is null
    and exists (
      select 1 from public.users u
      where u.id = (select auth.uid())
        and u.account_status = 'active'::public.account_status_type
        and u.is_verified_18 is true
    )
    and exists (
      select 1 from public.user_identities ui
      where ui.id = (select auth.uid())
        and ui.ktp_verification_status = 'verified'::public.ktp_status_type
    )
    and exists (
      select 1 from public.professional_provider_profiles pp
      where pp.user_id = (select auth.uid())
        and pp.is_profile_complete is true
        and pp.review_status in ('pending_review', 'approved')
    )
    and exists (
      select 1
      from public.professional_service_subcategories sc
      join public.professional_service_categories c on c.id = sc.category_id
      where sc.id = professional_service_applications.subcategory_id
        and sc.is_active is true
        and c.is_active is true
        and professional_service_applications.delivery_modes <@ sc.delivery_modes
    )
    and (
      credential_document_path is null
      or credential_document_path like ((select auth.uid())::text || '/%')
    )
    and (
      supporting_document_path is null
      or supporting_document_path like ((select auth.uid())::text || '/%')
    )
  );

comment on policy professional_service_applications_owner_insert
  on public.professional_service_applications is
  'Allows an eligible standalone Professional Provider to submit an application without a Talent Aktivitas profile.';

comment on policy professional_service_applications_owner_revision_update
  on public.professional_service_applications is
  'Allows an eligible standalone Professional Provider to resubmit only their own returned application.';

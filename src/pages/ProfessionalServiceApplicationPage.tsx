import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../styles/professional-application-android.css';
import { ArrowLeft, BriefcaseBusiness, Upload, ShieldCheck, Clock3, FileCheck2, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { getProfessionalVerificationGuide } from '../lib/professionalServiceVerification';
import { professionalPricingUnits, getProfessionalPricingUnit } from '../lib/professionalServicePricing';

interface Subcategory {
  id: string;
  title: string;
  description: string;
  verification_level: 'identity' | 'reference' | 'credential' | 'license';
  delivery_modes: string[];
  category_id: string;
  category_title: string;
}
interface Application {
  id: string;
  status: string;
  admin_note: string | null;
  created_at: string;
  subcategory_id: string;
  service_description: string;
  experience_years: number;
  service_city: string;
  delivery_modes: string[];
  rate_amount: number;
  pricing_unit: string;
  session_duration_minutes: number | null;
  daily_start_time: string | null;
  daily_end_time: string | null;
  project_deliverables: string[];
  included_revisions: number;
  project_acceptance_criteria: string | null;
  credential_document_path: string | null;
  supporting_document_path: string | null;
}
interface StatusHistoryEntry {
  id: string;
  application_id: string;
  from_status: string | null;
  to_status: string;
  admin_note: string | null;
  actor_role: 'applicant' | 'admin' | 'system';
  created_at: string;
}
interface Props { onNavigate: (path: AppRoute) => void; }

const statusLabels: Record<string, string> = {
  pending: 'Menunggu pemeriksaan',
  under_review: 'Sedang diperiksa',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  needs_revision: 'Perlu perbaikan',
};
const verificationLabels: Record<string, string> = {
  identity: 'Pemeriksaan identitas',
  reference: 'Pemeriksaan identitas dan referensi',
  credential: 'Wajib dokumen kompetensi/sertifikat',
  license: 'Wajib izin atau lisensi profesi yang berlaku',
};
const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const maxFileSize = 10 * 1024 * 1024;

export const ProfessionalServiceApplicationPage: React.FC<Props> = ({ onNavigate }) => {
  const { user, isAuthLoading } = useAuth();
  const [categories, setCategories] = useState<{ id: string; title: string; items: Subcategory[] }[]>([]);
  const [profileName, setProfileName] = useState('');
  const [profileCity, setProfileCity] = useState('');
  const [profileHeadline, setProfileHeadline] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileApproved, setProfileApproved] = useState(false);
  const [applications, setApplications] = useState<Application[]>([]);
  const [statusHistory, setStatusHistory] = useState<Record<string, StatusHistoryEntry[]>>({});
  const [editingApplicationId, setEditingApplicationId] = useState<string | null>(null);
  const [existingCredentialPath, setExistingCredentialPath] = useState<string | null>(null);
  const [existingSupportingPath, setExistingSupportingPath] = useState<string | null>(null);
  const [subcategoryId, setSubcategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [experience, setExperience] = useState('0');
  const [city, setCity] = useState('');
  const [modes, setModes] = useState<string[]>(['offline']);
  const [rate, setRate] = useState('');
  const [unit, setUnit] = useState('per_session');
  const [sessionDuration, setSessionDuration] = useState('60');
  const [dailyStart, setDailyStart] = useState('09:00');
  const [dailyEnd, setDailyEnd] = useState('17:00');
  const [projectDeliverables, setProjectDeliverables] = useState('');
  const [includedRevisions, setIncludedRevisions] = useState('0');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('');
  const [credentialFile, setCredentialFile] = useState<File | null>(null);
  const [supportingFile, setSupportingFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [providerSchemaReady, setProviderSchemaReady] = useState(true);
  const [eligibility, setEligibility] = useState<{
    loading: boolean;
    accountStatus: string | null;
    ageVerified: boolean;
    ktpStatus: string | null;
    error: string | null;
  }>({ loading: true, accountStatus: null, ageVerified: false, ktpStatus: null, error: null });
  const canSubmitApplication = !eligibility.loading
    && !eligibility.error
    && eligibility.accountStatus === 'active'
    && eligibility.ageVerified
    && eligibility.ktpStatus === 'verified';
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const loadGenerationRef = useRef(0);
  const submitLockRef = useRef(false);

  const selectedSubcategory = useMemo(
    () => categories.flatMap((category) => category.items).find((item) => item.id === subcategoryId),
    [categories, subcategoryId],
  );
  const requiresCredential = selectedSubcategory?.verification_level === 'credential' || selectedSubcategory?.verification_level === 'license';
  const requiresSupportingEvidence = selectedSubcategory?.verification_level === 'reference';

  const load = async (isCurrent: () => boolean = () => true) => {
    if (!user) {
      setCategories([]);
      setApplications([]);
      setStatusHistory({});
      setProfileName('');
      setProfileCity('');
      setProfileHeadline('');
      setProfileBio('');
      setProfileApproved(false);
      setEditingApplicationId(null);
      setExistingCredentialPath(null);
      setExistingSupportingPath(null);
      setCredentialFile(null);
      setSupportingFile(null);
      setEligibility({ loading: false, accountStatus: null, ageVerified: false, ktpStatus: null, error: null });
      setLoading(false);
      return;
    }
    setLoading(true);
    setEligibility({ loading: true, accountStatus: null, ageVerified: false, ktpStatus: null, error: null });
    setCategories([]);
    setApplications([]);
    setStatusHistory({});
    setProfileName('');
    setProfileCity('');
    setProfileHeadline('');
    setProfileBio('');
    setProfileApproved(false);
    setError('');
    setSuccess('');
    const [{ data: categoryRows, error: categoryError }, { data: applicationRows, error: applicationError }, { data: professionalProfile, error: professionalProfileError }, { data: accountRow, error: accountError }, { data: identityRow, error: identityError }] = await Promise.all([
      supabase.from('professional_service_categories')
        .select('id,title,professional_service_subcategories(id,title,description,verification_level,delivery_modes,category_id)')
        .eq('is_active', true)
        .eq('professional_service_subcategories.is_active', true)
        .order('sort_order', { ascending: true }),
      supabase.from('professional_service_applications')
        .select('id,status,admin_note,created_at,subcategory_id,service_description,experience_years,service_city,delivery_modes,rate_amount,pricing_unit,session_duration_minutes,daily_start_time,daily_end_time,project_deliverables,included_revisions,project_acceptance_criteria,credential_document_path,supporting_document_path')
        .eq('applicant_id', user.id)
        .order('created_at', { ascending: false }),
      supabase.from('professional_provider_profiles').select('user_id,display_name,city,headline,bio,review_status').eq('user_id', user.id).maybeSingle(),
      supabase.from('users').select('account_status,is_verified_18').eq('id', user.id).maybeSingle(),
      supabase.from('user_identities').select('ktp_verification_status').eq('id', user.id).maybeSingle(),
    ]);
    if (!isCurrent()) return;
    setEligibility({
      loading: false,
      accountStatus: accountRow?.account_status || null,
      ageVerified: accountRow?.is_verified_18 === true,
      ktpStatus: identityRow?.ktp_verification_status || null,
      error: accountError || identityError ? 'Status akun dan verifikasi belum dapat diperiksa. Muat ulang halaman sebelum mengirim pengajuan.' : null,
    });
    const ownedApplicationIds = (applicationRows || []).map((application) => application.id);
    const { data: historyRows, error: historyError } = ownedApplicationIds.length
      ? await supabase.from('professional_service_application_status_history')
          .select('id,application_id,from_status,to_status,admin_note,actor_role,created_at')
          .in('application_id', ownedApplicationIds)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
      : { data: [], error: null };
    if (!isCurrent()) return;
    const normalized = (categoryRows || []).map((category: any) => ({
      id: category.id,
      title: category.title,
      items: (category.professional_service_subcategories || []).map((item: any) => ({
        ...item,
        category_title: category.title,
      })),
    }));
    setCategories(normalized);
    setApplications(applicationRows || []);
    setStatusHistory((historyRows || []).reduce((acc: Record<string, StatusHistoryEntry[]>, entry: StatusHistoryEntry) => {
      (acc[entry.application_id] ||= []).push(entry);
      return acc;
    }, {}));
    if (professionalProfile) {
      setProfileName(professionalProfile.display_name || '');
      setProfileCity(professionalProfile.city || '');
      setProfileHeadline(professionalProfile.headline || '');
      setProfileBio(professionalProfile.bio || '');
      setProfileApproved(professionalProfile.review_status === 'approved');
    } else {
      setProfileName((user.user_metadata?.full_name || user.user_metadata?.name || '').toString());
    }
    // Only PostgREST's explicit missing-relation code means the table is absent
    // from the API schema cache. Permission/network/other query errors must not
    // incorrectly disable the entire registration flow as "coming soon".
    const providerSchemaMissing = professionalProfileError?.code === 'PGRST205';
    setProviderSchemaReady(!providerSchemaMissing);
    if (categoryError) setError('Daftar jenis jasa belum dapat dimuat. Coba muat ulang halaman atau hubungi admin YUKU.');
    else if (providerSchemaMissing) setError('Pendaftaran Jasa Profesional sedang disiapkan. Pengajuan baru belum dapat dikirim untuk sementara.');
    else if (professionalProfileError) setError('Profil profesional belum dapat dimuat. Silakan coba lagi.');
    else if (applicationError) setError('Riwayat pengajuan belum dapat dimuat.');
    else if (historyError) setError('Riwayat perubahan status belum dapat dimuat. Coba muat ulang halaman.');
    setLoading(false);
  };

  useEffect(() => {
    const generation = ++loadGenerationRef.current;
    let active = true;
    void load(() => active && loadGenerationRef.current === generation);
    return () => { active = false; };
  }, [user?.id]);

  const toggleMode = (mode: string) => setModes((current) =>
    current.includes(mode) ? current.filter((item) => item !== mode) : [...current, mode],
  );

  // Client-side signature checks are defense in depth only; server-side malware scanning
  // and file inspection are still required before this feature is enabled in production.
  const validateFile = async (file: File | null, label: string) => {
    if (!file) return '';
    if (!allowedTypes.includes(file.type)) return label + ' harus PDF, JPG, PNG, atau WebP.';
    if (file.size > maxFileSize) return label + ' maksimal 10 MB.';
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const startsWith = (bytes: number[]) => bytes.every((value, index) => header[index] === value);
    const isValidSignature =
      (file.type === 'application/pdf' && startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) ||
      (file.type === 'image/jpeg' && startsWith([0xff, 0xd8, 0xff])) ||
      (file.type === 'image/png' && startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
      (file.type === 'image/webp' && startsWith([0x52, 0x49, 0x46, 0x46]) &&
        header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50);
    if (!isValidSignature) return label + ' tidak cocok dengan format file yang dipilih.';
    return '';
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    const rejectSubmission = (message: string) => {
      setError(message);
      submitLockRef.current = false;
    };
    setError('');
    setSuccess('');
    if (!user) { rejectSubmission('Silakan masuk ke akun YUKU terlebih dahulu.'); return; }
    if (!canSubmitApplication) {
      rejectSubmission('Selesaikan verifikasi akun, usia 18+, dan KTP terlebih dahulu sebelum mengirim atau memperbaiki pengajuan.');
      return;
    }
    if (!profileApproved && profileName.trim().length < 2) { rejectSubmission('Isi nama tampilan profesional minimal 2 karakter.'); return; }
    if (!profileApproved && profileCity.trim().length < 2) { rejectSubmission('Isi kota domisili profil profesional.'); return; }
    if (!profileApproved && profileHeadline.trim().length < 3) { rejectSubmission('Isi judul keahlian profesional minimal 3 karakter.'); return; }
    if (!profileApproved && profileBio.trim().length < 20) { rejectSubmission('Bio profesional minimal 20 karakter.'); return; }
    if (!selectedSubcategory) { rejectSubmission('Pilih jenis jasa yang ingin ditawarkan.'); return; }
    if (description.trim().length < 30) { rejectSubmission('Deskripsi layanan minimal 30 karakter.'); return; }
    const experienceYears = Number(experience);
    if (!Number.isInteger(experienceYears) || experienceYears < 0 || experienceYears > 80) { rejectSubmission('Pengalaman harus berupa angka bulat 0–80 tahun.'); return; }
    const rateAmount = Number(rate);
    if (!/^\d+$/.test(rate) || !Number.isSafeInteger(rateAmount) || rateAmount < 10000) { rejectSubmission('Tarif minimal Rp10.000 dan harus berupa angka yang valid.'); return; }
    if (!city.trim()) { rejectSubmission('Isi kota atau area layanan.'); return; }
    if (!modes.length) { rejectSubmission('Pilih minimal satu metode layanan.'); return; }
    const durationMinutes = Number(sessionDuration);
    const revisions = Number(includedRevisions);
    const deliverables = projectDeliverables.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
    if (unit === 'per_session' && (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 1440)) { rejectSubmission('Durasi sesi harus 15–1.440 menit.'); return; }
    if (unit === 'per_day' && (!dailyStart || !dailyEnd || dailyEnd <= dailyStart)) { rejectSubmission('Jam selesai layanan harian harus setelah jam mulai.'); return; }
    if (unit === 'per_project' && (!deliverables.length || deliverables.length > 20 || !Number.isInteger(revisions) || revisions < 0 || revisions > 20 || acceptanceCriteria.trim().length < 20)) { rejectSubmission('Untuk tarif proyek, isi 1–20 hasil kerja, 0–20 revisi, dan kriteria penerimaan minimal 20 karakter.'); return; }
    if (requiresCredential && !credentialFile && !existingCredentialPath) { rejectSubmission('Jenis jasa ini wajib melampirkan sertifikat kompetensi atau izin profesi.'); return; }
    if (requiresSupportingEvidence && !supportingFile && !existingSupportingPath) { rejectSubmission('Jenis jasa ini wajib melampirkan bukti pengalaman atau referensi yang dapat diperiksa.'); return; }
    let fileErrors: string[];
    try {
      fileErrors = await Promise.all([
        validateFile(credentialFile, 'Dokumen kompetensi/izin profesi'),
        validateFile(supportingFile, 'Dokumen pendukung'),
      ]);
    } catch {
      rejectSubmission('Dokumen belum dapat diperiksa. Pilih ulang file dan coba lagi.');
      return;
    }
    const fileError = fileErrors.find(Boolean);
    if (fileError) { rejectSubmission(fileError); return; }

    setSubmitting(true);
    const uploadedPaths: string[] = [];
    let applicationWriteAttempted = false;
    try {
      if (!profileApproved) {
      const { error: profileSaveError } = await supabase.from('professional_provider_profiles').upsert({
        user_id: user.id,
        display_name: profileName.trim(),
        city: profileCity.trim(),
        headline: profileHeadline.trim(),
        bio: profileBio.trim(),
        is_profile_complete: true,
      }, { onConflict: 'user_id' });
      if (profileSaveError) throw new Error('Profil profesional belum berhasil disimpan: ' + profileSaveError.message);
      }

      const uploadPrivate = async (file: File | null, label: string) => {
        if (!file) return null;
        const extensionByMime: Record<string, string> = {
          'application/pdf': 'pdf',
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
        };
        const ext = extensionByMime[file.type] || 'bin';
        const path = `${user.id}/${crypto.randomUUID()}-${label}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('professional-service-documents')
          .upload(path, file, { upsert: false, contentType: file.type });
        if (uploadError) throw new Error('Gagal mengunggah ' + label + '. Periksa koneksi internet dan coba lagi.');
        uploadedPaths.push(path);
        return path;
      };
      const credentialPath = credentialFile
        ? await uploadPrivate(credentialFile, 'credential')
        : existingCredentialPath;
      const supportingPath = supportingFile
        ? await uploadPrivate(supportingFile, 'supporting')
        : existingSupportingPath;
      const payload = {
        applicant_id: user.id,
        subcategory_id: subcategoryId,
        service_description: description.trim(),
        experience_years: experienceYears,
        service_city: city.trim(),
        delivery_modes: modes,
        rate_amount: rateAmount,
        pricing_unit: unit,
        session_duration_minutes: unit === 'per_session' ? durationMinutes : null,
        daily_start_time: unit === 'per_day' ? dailyStart : null,
        daily_end_time: unit === 'per_day' ? dailyEnd : null,
        project_deliverables: unit === 'per_project' ? deliverables : [],
        included_revisions: unit === 'per_project' ? revisions : 0,
        project_acceptance_criteria: unit === 'per_project' ? acceptanceCriteria.trim() : null,
        credential_document_path: credentialPath,
        supporting_document_path: supportingPath,
        status: 'pending',
        admin_note: null,
        reviewed_by: null,
        reviewed_at: null,
        verification_note: null,
        verification_checked_by: null,
        verification_checked_at: null,
      };
      applicationWriteAttempted = true;
      if (editingApplicationId) {
        const { data: updatedApplication, error: updateError } = await supabase
          .from('professional_service_applications')
          .update(payload)
          .eq('id', editingApplicationId)
          .eq('applicant_id', user.id)
          .eq('status', 'needs_revision')
          .select('id')
          .maybeSingle();
        if (updateError || !updatedApplication) {
          throw new Error('Pengajuan tidak berhasil diperbarui. Muat ulang riwayat dan coba lagi.');
        }
      } else {
        const { error: insertError } = await supabase
          .from('professional_service_applications')
          .insert(payload);
        if (insertError) throw new Error('Pengajuan belum tersimpan: ' + insertError.message);
      }
      let documentCleanupWarning = false;
      if (editingApplicationId) {
        const replacedPaths = [
          credentialFile && existingCredentialPath ? existingCredentialPath : null,
          supportingFile && existingSupportingPath ? existingSupportingPath : null,
        ].filter(Boolean) as string[];
        if (replacedPaths.length) {
          const referenceChecks = await Promise.all(replacedPaths.map(async (path) => {
            const [{ data: credentialReferences, error: credentialReferenceError }, { data: supportingReferences, error: supportingReferenceError }] = await Promise.all([
              supabase.from('professional_service_applications')
                .select('id')
                .eq('credential_document_path', path)
                .limit(1),
              supabase.from('professional_service_applications')
                .select('id')
                .eq('supporting_document_path', path)
                .limit(1),
            ]);
            return {
              path,
              referenced: Boolean(credentialReferences?.length || supportingReferences?.length),
              failed: Boolean(credentialReferenceError || supportingReferenceError),
            };
          }));
          const safeToRemove = referenceChecks
            .filter((check) => !check.referenced && !check.failed)
            .map((check) => check.path);
          documentCleanupWarning = referenceChecks.some((check) => check.referenced || check.failed);
          if (safeToRemove.length) {
            const { error: cleanupError } = await supabase.storage
              .from('professional-service-documents')
              .remove(safeToRemove);
            documentCleanupWarning = documentCleanupWarning || Boolean(cleanupError);
          }
        }
      }
      const submissionSuccessMessage = editingApplicationId
        ? 'Perbaikan berhasil dikirim ulang. Pengajuan kembali masuk antrean pemeriksaan.'
        : 'Pengajuan berhasil dikirim. Tim YUKU akan memeriksa data dan dokumen sebelum layanan dapat ditampilkan.';
      setSuccess(documentCleanupWarning
        ? submissionSuccessMessage + ' Dokumen lama belum berhasil dibersihkan dan perlu ditinjau Admin.'
        : submissionSuccessMessage);
      setSubcategoryId('');
      setDescription('');
      setExperience('0');
      setCity('');
      setModes(['offline']);
      setRate('');
      setUnit('per_session');
      setSessionDuration('60'); setDailyStart('09:00'); setDailyEnd('17:00'); setProjectDeliverables(''); setIncludedRevisions('0'); setAcceptanceCriteria('');
      setCredentialFile(null);
      setSupportingFile(null);
      setEditingApplicationId(null);
      setExistingCredentialPath(null);
      setExistingSupportingPath(null);
      await load();
    } catch (err) {
      let rollbackCleanupFailed = false;
      // Once a database write has been attempted, its outcome may be ambiguous
      // (for example, a network interruption after the server committed). Keep
      // uploaded files rather than risk deleting documents now referenced by a
      // successfully saved application. Admin reconciliation can clean orphans.
      if (uploadedPaths.length && !applicationWriteAttempted) {
        try {
          const { error: rollbackError } = await supabase.storage
            .from('professional-service-documents')
            .remove(uploadedPaths);
          rollbackCleanupFailed = Boolean(rollbackError);
        } catch {
          rollbackCleanupFailed = true;
        }
      }
      setError(
        (err instanceof Error ? err.message : 'Terjadi kesalahan saat mengirim pengajuan.')
        + (applicationWriteAttempted
          ? ' Status penyimpanan belum dapat dipastikan. Dokumen baru dipertahankan agar tidak terhapus; periksa riwayat sebelum mencoba mengirim ulang.'
          : rollbackCleanupFailed
            ? ' Sebagian dokumen sementara belum berhasil dibersihkan dan perlu ditinjau Admin.'
            : ''),
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (isAuthLoading) return (
    <main className="yuku-professional-application-state min-h-[70vh] bg-[#F7F7F8] px-3 py-7 sm:px-4 sm:py-10" aria-live="polite">
      <section className="mx-auto max-w-lg rounded-3xl border border-[#E7E7EB] bg-white p-5 text-center shadow-sm sm:p-6">
        <Loader2 className="mx-auto h-9 w-9 animate-spin text-blue-700" />
        <h1 className="mt-3 text-lg font-extrabold text-slate-900">Memeriksa sesi akun...</h1>
        <p className="mt-2 text-sm text-slate-500">Mohon tunggu sebentar.</p>
      </section>
    </main>
  );

  if (user && !loading && !providerSchemaReady) return (
    <main className="yuku-professional-application-state min-h-[70vh] bg-[#F7F7F8] px-3 py-7 sm:px-4 sm:py-10">
      <section className="mx-auto max-w-lg rounded-3xl border border-amber-200 bg-white p-5 text-center shadow-sm sm:p-6">
        <AlertCircle className="mx-auto h-9 w-9 text-amber-600"/>
        <h1 className="mt-3 text-lg font-extrabold text-slate-900">Pendaftaran segera dibuka</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">Pendaftaran Jasa Profesional sedang disiapkan. Untuk sementara, pengajuan belum dapat dikirim. Silakan kembali lagi nanti.</p>
        <button onClick={() => onNavigate('/jasa-profesional')} className="mt-5 rounded-xl bg-[#2563EB] px-5 py-3 text-xs font-bold text-white">Kembali ke Jasa Profesional</button>
      </section>
    </main>
  );

  if (!user) return (
    <main className="min-h-[70vh] bg-[#F7F7F8] px-3 py-7 sm:px-4 sm:py-10">
      <section className="mx-auto max-w-lg rounded-3xl border border-[#E7E7EB] bg-white p-5 text-center shadow-sm sm:p-6">
        <ShieldCheck className="mx-auto h-9 w-9 text-blue-700"/>
        <h1 className="mt-3 text-lg font-extrabold text-slate-900">Masuk untuk mendaftar</h1>
        <p className="mt-2 text-sm text-slate-500">Pengajuan jasa profesional hanya tersedia untuk pengguna yang sudah masuk ke YUKU.</p>
        <div className="mt-5 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button onClick={() => { try { localStorage.setItem('yuku_onboarding_intent', 'professional_provider'); } catch {} onNavigate('/login'); }} className="rounded-xl bg-[#2563EB] px-5 py-3 text-xs font-bold text-white">Masuk ke akun</button>
          <button onClick={() => { try { localStorage.setItem('yuku_onboarding_intent', 'professional_provider'); } catch {} onNavigate('/register'); }} className="rounded-xl border border-blue-200 bg-white px-5 py-3 text-xs font-bold text-blue-800">Buat akun YUKU</button>
        </div>
      </section>
    </main>
  );

  return (
    <main className="yuku-professional-application-page w-full min-w-0 min-h-screen bg-[#F7F7F8] pb-4 sm:pb-32">
      <header className="bg-gradient-to-br from-[#172554] to-[#1D4ED8] px-3 py-4 text-white sm:px-4 sm:py-7">
        <div className="mx-auto max-w-3xl">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><button onClick={() => onNavigate('/jasa-profesional')} className="inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-blue-100"><ArrowLeft className="h-4 w-4"/> Kembali</button>{user && profileApproved && eligibility.accountStatus === 'active' && <button onClick={() => onNavigate('/dashboard-jasa-profesional')} className="rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-[10px] font-bold text-white">Dashboard penyedia</button>}</div>
          <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15"><BriefcaseBusiness className="h-5 w-5"/></span><div><p className="text-[10px] font-bold uppercase tracking-widest text-blue-200">PENDAFTARAN PENYEDIA JASA</p><h1 className="text-lg font-extrabold tracking-tight sm:text-xl">Daftar sebagai Penyedia Jasa Profesional</h1></div></div>
          <p className="mt-3 max-w-xl text-xs leading-relaxed text-blue-100">Isi profil dan detail jasa yang ingin ditawarkan. Setelah itu, kirim dokumen yang diminta dan ajukan pemeriksaan Admin. Satu akun YUKU dapat digunakan untuk Pelanggan maupun penyedia jasa.</p>
        </div>
      </header>

      <div className="mx-auto mt-4 max-w-3xl space-y-3 px-3 sm:mt-5 sm:space-y-4 sm:px-4">
        {success && <div className="flex gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900"><CheckCircle2 className="h-4 w-4 shrink-0"/>{success}</div>}
        {error && <div className="flex gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900"><AlertCircle className="h-4 w-4 shrink-0"/>{error}</div>}
        {eligibility.loading
          ? <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600">Memeriksa status akun dan verifikasi sebelum pengajuan...</div>
          : eligibility.error
            ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900"><strong>Verifikasi belum dapat diperiksa.</strong><p className="mt-1">{eligibility.error}</p><button type="button" onClick={() => void load()} className="mt-3 rounded-lg bg-amber-900 px-3 py-2 font-bold text-white">Periksa kembali</button></div>
            : !canSubmitApplication
              ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900"><strong>Selesaikan verifikasi sebelum mendaftar.</strong><ul className="mt-2 list-disc space-y-1 pl-4">{eligibility.accountStatus !== 'active' && <li>Akun harus berstatus aktif.</li>}{!eligibility.ageVerified && <li>Verifikasi usia 18+ belum selesai.</li>}{eligibility.ktpStatus !== 'verified' && <li>Verifikasi KTP {eligibility.ktpStatus === 'pending_review' ? 'sedang diperiksa' : eligibility.ktpStatus === 'rejected' ? 'ditolak dan perlu diperbaiki' : 'belum selesai'}.</li>}</ul><button type="button" onClick={() => onNavigate('/verifikasi-ktp')} className="mt-3 rounded-lg bg-[#2563EB] px-3 py-2 font-bold text-white">Buka Verifikasi Identitas</button></div>
              : <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><ShieldCheck className="mr-1 inline h-4 w-4"/> Verifikasi akun, usia, dan KTP sudah memenuhi syarat pengajuan.</div>}

        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-[#E7E7EB] bg-white p-4 shadow-sm sm:p-6">
          <fieldset disabled={!canSubmitApplication || submitting || loading} className="min-w-0 space-y-4 disabled:cursor-not-allowed">
          {profileApproved ? <section className="rounded-xl border border-emerald-100 bg-emerald-50 p-3"><h2 className="text-sm font-extrabold text-emerald-900">Profil profesional sudah disetujui</h2><p className="mt-1 text-[11px] leading-relaxed text-emerald-800">Pengajuan layanan baru tidak mengubah profil publik yang sudah disetujui. Untuk mengedit nama, kota, judul keahlian, atau bio, gunakan menu edit profil di Dashboard Penyedia. Perubahan akan diperiksa Admin terlebih dahulu.</p></section> : <>
          <section><h2 className="text-sm font-extrabold text-slate-900">Profil penyedia profesional</h2><p className="mt-1 text-[11px] text-slate-500">Profil ini berdiri sendiri dan tidak membuat profil Companion. Profil baru tampil publik setelah layanan disetujui Admin.</p></section>
          <label className="block text-xs font-bold text-slate-700">Nama tampilan profesional<input value={profileName} onChange={(e) => setProfileName(e.target.value)} maxLength={100} required placeholder="Nama yang ingin ditampilkan" className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></label>
          <label className="block text-xs font-bold text-slate-700">Kota domisili<input value={profileCity} onChange={(e) => setProfileCity(e.target.value)} maxLength={100} required placeholder="Contoh: Bogor" className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-blue-500" /></label>
          <label className="block text-xs font-bold text-slate-700">Judul keahlian<input value={profileHeadline} onChange={(e) => setProfileHeadline(e.target.value)} maxLength={200} required placeholder="Contoh: Fotografer dan videografer profesional" className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-blue-500" /></label>
          <label className="block text-xs font-bold text-slate-700">Tentang penyedia<textarea value={profileBio} onChange={(e) => setProfileBio(e.target.value)} rows={3} maxLength={2000} required placeholder="Ceritakan pengalaman, pendekatan kerja, dan keahlian Anda (minimal 20 karakter)." className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-blue-500" /></label>
          </>}
          <div className="border-t border-slate-100 pt-4"><h2 className="text-sm font-extrabold text-slate-900">{editingApplicationId ? 'Perbaiki pengajuan layanan' : 'Informasi layanan'}</h2><p className="mt-1 text-[11px] text-slate-500">Pilih satu jenis jasa per pengajuan.</p></div>
          <label className="block text-xs font-bold text-slate-700">Jenis jasa
            <select value={subcategoryId} disabled={!!editingApplicationId} onChange={(e) => { const nextId = e.target.value; setSubcategoryId(nextId); const nextItem = categories.flatMap((category) => category.items).find((item) => item.id === nextId); setModes(nextItem?.delivery_modes || ['offline']); }} required className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500">
              <option value="">Pilih jenis jasa</option>
              {categories.map((category) => <optgroup key={category.id} label={category.title}>{category.items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</optgroup>)}
            </select>
          </label>
          {editingApplicationId && <p className="-mt-2 text-[10px] text-slate-500">Jenis jasa dikunci selama revisi. Untuk menawarkan jenis jasa lain, buat pengajuan baru setelah pengajuan ini selesai.</p>}
          {selectedSubcategory && <div className="rounded-xl bg-[#F4F4F6] p-3 text-[11px] leading-relaxed text-blue-900"><ShieldCheck className="mr-1 inline h-3.5 w-3.5"/><strong>{verificationLabels[selectedSubcategory.verification_level]}</strong><p className="mt-1">{getProfessionalVerificationGuide(selectedSubcategory.id).applicant}</p></div>}
          <label className="block text-xs font-bold text-slate-700">Deskripsi layanan
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={3000} required placeholder="Jelaskan keahlian dan cakupan pekerjaan. Untuk sesi: durasi. Untuk harian: jam kerja. Untuk proyek: hasil kerja, revisi, dan tenggat (minimal 30 karakter)." className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-blue-500"/>
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold text-slate-700">Pengalaman (tahun)<input type="number" min="0" max="80" value={experience} onChange={(e) => setExperience(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs"/></label>
            <label className="block text-xs font-bold text-slate-700">Kota/area layanan<input value={city} onChange={(e) => setCity(e.target.value)} maxLength={120} required placeholder="Contoh: Bogor" className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs"/></label>
          </div>
          <fieldset><legend className="text-xs font-bold text-slate-700">Metode layanan</legend><div className="mt-2 flex gap-2">{(selectedSubcategory?.delivery_modes || ['offline']).map((mode) => <label key={mode} className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${modes.includes(mode) ? 'border-blue-400 bg-[#F4F4F6] text-blue-800' : 'border-slate-200 text-slate-600'}`}><input type="checkbox" checked={modes.includes(mode)} onChange={() => toggleMode(mode)}/>{mode === 'offline' ? 'Offline' : 'Online'}</label>)}</div></fieldset>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold text-slate-700">Tarif (Rp)<input inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value.replace(/\D/g,''))} required placeholder="Contoh: 150000" className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs"/></label>
            <label className="block text-xs font-bold text-slate-700">Satuan tarif<select value={unit} onChange={(e) => setUnit(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs">{professionalPricingUnits.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          </div>

          {unit === 'per_session' && <label className="block text-xs font-bold text-slate-700">Durasi sesi (menit)<input type="number" min="15" max="1440" value={sessionDuration} onChange={(e) => setSessionDuration(e.target.value)} required className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" /></label>}
          {unit === 'per_day' && <div className="grid grid-cols-2 gap-3"><label className="block text-xs font-bold text-slate-700">Jam mulai<input type="time" value={dailyStart} onChange={(e) => setDailyStart(e.target.value)} required className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" /></label><label className="block text-xs font-bold text-slate-700">Jam selesai<input type="time" value={dailyEnd} onChange={(e) => setDailyEnd(e.target.value)} required className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" /></label></div>}
          {unit === 'per_project' && <div className="space-y-3"><label className="block text-xs font-bold text-slate-700">Hasil kerja yang diserahkan (satu per baris)<textarea value={projectDeliverables} onChange={(e) => setProjectDeliverables(e.target.value)} rows={3} required placeholder="Contoh: 10 foto edit" className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-xs" /></label><label className="block text-xs font-bold text-slate-700">Jumlah revisi termasuk<input type="number" min="0" max="20" value={includedRevisions} onChange={(e) => setIncludedRevisions(e.target.value)} required className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" /></label><label className="block text-xs font-bold text-slate-700">Kriteria hasil diterima<textarea value={acceptanceCriteria} onChange={(e) => setAcceptanceCriteria(e.target.value)} rows={3} minLength={20} required placeholder="Jelaskan syarat hasil kerja dianggap selesai (minimal 20 karakter)." className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-xs" /></label></div>}
          <section className="border-t border-slate-100 pt-4"><h2 className="text-sm font-extrabold text-slate-900">Dokumen verifikasi</h2><p className="mt-1 text-[11px] leading-relaxed text-slate-500">Dokumen disimpan di penyimpanan privat dan hanya dapat diakses pemilik akun serta admin yang berwenang. Maksimal 10 MB per file (PDF/JPG/PNG/WebP).</p></section>
          <label className="block rounded-xl border border-dashed border-blue-300 bg-[#F4F4F6] p-3.5 sm:p-4 text-xs text-slate-700"><span className="flex items-center gap-2 font-bold"><Upload className="h-4 w-4 text-blue-700"/> Sertifikat, izin, SIM, atau bukti kompetensi {requiresCredential ? '(wajib)' : '(jika ada)'}</span><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setCredentialFile(e.target.files?.[0] || null)} className="mt-3 block w-full text-[11px]"/>{credentialFile ? <span className="mt-2 block text-[10px] text-emerald-700">{credentialFile.name}</span> : existingCredentialPath && <span className="mt-2 block text-[10px] text-emerald-700">Dokumen sebelumnya tersimpan — unggah file baru jika ingin menggantinya.</span>}</label>
          <label className="block rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-700"><span className="flex items-center gap-2 font-bold"><FileCheck2 className="h-4 w-4 text-blue-700"/> Portofolio, bukti pengalaman, atau dokumen referensi {requiresSupportingEvidence ? '(wajib untuk verifikasi referensi)' : '(opsional)'}</span><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setSupportingFile(e.target.files?.[0] || null)} className="mt-3 block w-full text-[11px]"/>{supportingFile ? <span className="mt-2 block text-[10px] text-emerald-700">{supportingFile.name}</span> : existingSupportingPath && <span className="mt-2 block text-[10px] text-emerald-700">Dokumen sebelumnya tersimpan — unggah file baru jika ingin menggantinya.</span>}</label>
          <div className="rounded-xl bg-amber-50 p-3 text-[10px] leading-relaxed text-amber-900"><strong>Catatan:</strong> Unggah hanya dokumen milik Anda dan tutupi nomor/data yang tidak diperlukan bila memungkinkan. Untuk profesi berizin, dokumen harus masih berlaku dan sesuai ruang lingkup layanan. Persetujuan YUKU bukan pengganti izin resmi, dan pengajuan yang disetujui belum otomatis membuka pemesanan.</div>
          <button disabled={!canSubmitApplication || submitting || loading} type="submit" className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] text-xs font-extrabold text-white disabled:opacity-50">{submitting ? <><Loader2 className="h-4 w-4 animate-spin"/> Mengirim pengajuan...</> : editingApplicationId ? 'Kirim ulang setelah perbaikan' : 'Kirim pengajuan untuk diperiksa'}</button>
          </fieldset>
        </form>

        <section className="rounded-2xl border border-[#E7E7EB] bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-sm font-extrabold text-slate-900">Riwayat pengajuan</h2>
          {loading ? <p className="mt-3 text-xs text-slate-500">Memuat riwayat...</p> : applications.length === 0 ? <p className="mt-3 text-xs text-slate-500">Belum ada pengajuan.</p> : <div className="mt-3 space-y-2">{applications.map((item) => <article key={item.id} className="rounded-xl border border-slate-100 p-3"><div className="flex items-center justify-between gap-3"><span className="text-xs font-bold text-slate-800">{statusLabels[item.status] || item.status}</span><span className="text-[10px] text-slate-500">{new Date(item.created_at).toLocaleDateString('id-ID')}</span></div><p className="mt-1 text-[11px] text-slate-600">{categories.flatMap((category) => category.items).find((itemCategory) => itemCategory.id === item.subcategory_id)?.title || 'Jasa profesional'}</p>{item.admin_note && <p className="mt-2 text-[11px] text-slate-600">Catatan admin: {item.admin_note}</p>}{statusHistory[item.id]?.length > 0 && <div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">Perjalanan pengajuan</p><ol className="space-y-3">{statusHistory[item.id].map((entry, index) => <li key={entry.id} className="relative pl-4"><span className={`absolute left-0 top-1.5 h-2 w-2 rounded-full ${index === statusHistory[item.id].length - 1 ? 'bg-blue-600' : 'bg-slate-300'}`}/><p className="text-[11px] font-bold text-slate-800">{entry.from_status ? (statusLabels[entry.from_status] || entry.from_status) + ' → ' : 'Pengajuan dibuat · '}{statusLabels[entry.to_status] || entry.to_status}</p><p className="mt-0.5 text-[10px] text-slate-500">{new Date(entry.created_at).toLocaleString('id-ID')} · {entry.actor_role === 'admin' ? 'Admin YUKU' : entry.actor_role === 'applicant' ? 'Pemohon' : 'Sistem'}</p>{entry.admin_note && <p className="mt-1 text-[10px] leading-relaxed text-slate-600">Catatan: {entry.admin_note}</p>}</li>)}</ol></div>}{item.status === 'needs_revision' && <button type="button" onClick={() => { setEditingApplicationId(item.id); setSubcategoryId(item.subcategory_id); setDescription(item.service_description); setExperience(String(item.experience_years)); setCity(item.service_city); setModes(item.delivery_modes || ['offline']); setRate(String(item.rate_amount)); setUnit(item.pricing_unit); setSessionDuration(String(item.session_duration_minutes ?? 60)); setDailyStart(item.daily_start_time || '09:00'); setDailyEnd(item.daily_end_time || '17:00'); setProjectDeliverables((item.project_deliverables || []).join('\n')); setIncludedRevisions(String(item.included_revisions ?? 0)); setAcceptanceCriteria(item.project_acceptance_criteria || ''); setExistingCredentialPath(item.credential_document_path); setExistingSupportingPath(item.supporting_document_path); setCredentialFile(null); setSupportingFile(null); setError(''); setSuccess(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="mt-3 rounded-lg bg-blue-100 px-3 py-2 text-[10px] font-bold text-blue-800">Perbaiki & kirim ulang</button>}</article>)}</div>}
        </section>
        <p className="flex items-center gap-2 px-1 text-[10px] text-slate-500"><Clock3 className="h-3.5 w-3.5"/> Proses pemeriksaan memerlukan waktu. Layanan belum ditampilkan selama status belum disetujui.</p>
      </div>
    </main>
  );
};

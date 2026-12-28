import '../styles/admin-professional-android.css';
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck, FileText, CheckCircle2, XCircle, Clock3, RefreshCw, AlertCircle, ExternalLink, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { getProfessionalVerificationGuide } from '../lib/professionalServiceVerification';
import { formatProfessionalRate } from '../lib/professionalServicePricing';

interface ApplicationRow {
  id: string;
  applicant_id: string;
  subcategory_id: string;
  service_description: string;
  experience_years: number;
  service_city: string;
  delivery_modes: string[];
  rate_amount: number;
  pricing_unit: string;
  credential_document_path: string | null;
  supporting_document_path: string | null;
  status: string;
  admin_note: string | null;
  created_at: string;
  subcategory: { title: string; verification_level: string; category: { title: string } };
  provider?: { display_name: string; avatar_url: string | null; city: string | null; is_profile_complete: boolean };
  credential_url?: string | null;
  supporting_url?: string | null;
  credential_url_error?: boolean;
  supporting_url_error?: boolean;
}
interface ProfileReviewRow {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  city: string | null;
  headline: string | null;
  bio: string | null;
  is_profile_complete: boolean;
  review_status: string;
  updated_at: string;
  professional_talent_services: { id: string; approval_status: string; is_active: boolean }[];
}
interface PendingProfileChangeRow {
  provider_id: string;
  display_name: string;
  city: string;
  headline: string;
  bio: string;
  updated_at: string;
  current_profile?: { display_name: string; city: string; headline: string; bio: string };
}
interface ProfileChangeAuditEntry {
  id: string;
  provider_id: string;
  actor_id: string | null;
  changed_fields: string[];
  before_values: Record<string, unknown>;
  after_values: Record<string, unknown>;
  changed_at: string;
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
const statusLabels: Record<string, string> = { pending: 'Menunggu', under_review: 'Sedang diperiksa', needs_revision: 'Perlu revisi', approved: 'Disetujui', rejected: 'Ditolak' };

export const AdminProfessionalServicesPage: React.FC<Props> = ({ onNavigate }) => {
  const { role, adminAccess, isAuthLoading } = useAuth();
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [rows, setRows] = useState<ApplicationRow[]>([]);
  const [profileRows, setProfileRows] = useState<ProfileReviewRow[]>([]);
  const [pendingProfileChanges, setPendingProfileChanges] = useState<PendingProfileChangeRow[]>([]);
  const [profileChangeHistory, setProfileChangeHistory] = useState<Record<string, ProfileChangeAuditEntry[]>>({});
  const [profileReviewNotes, setProfileReviewNotes] = useState<Record<string, string>>({});
  const [profileChangeReviewNotes, setProfileChangeReviewNotes] = useState<Record<string, string>>({});
  const [activeQueue, setActiveQueue] = useState<'applications' | 'profiles' | 'profile_changes'>('applications');
  const [actingProfileId, setActingProfileId] = useState<string | null>(null);
  const [statusHistory, setStatusHistory] = useState<Record<string, StatusHistoryEntry[]>>({});
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [verificationNotes, setVerificationNotes] = useState<Record<string, string>>({});
  const [openingDocument, setOpeningDocument] = useState<string | null>(null);
  const [filter, setFilter] = useState('pending');
  const [page, setPage] = useState(0);
  const [totalRows, setTotalRows] = useState(0);
  const [error, setError] = useState('');
  const PAGE_SIZE = 20;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
    setError('');
    let query = supabase
      .from('professional_service_applications')
      .select('id, applicant_id, subcategory_id, service_description, experience_years, service_city, delivery_modes, rate_amount, pricing_unit, credential_document_path, supporting_document_path, status, admin_note, created_at, subcategory:professional_service_subcategories!inner(title, verification_level, category:professional_service_categories!inner(title))', { count: 'exact' })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (filter !== 'all') query = query.eq('status', filter);
    const { data, error: queryError, count } = await query;
    if (queryError) {
      setError('Data pengajuan belum dapat dimuat. Pastikan migrasi aplikasi profesional sudah diterapkan dan akses admin Talent tersedia.');
      setRows([]);
      setTotalRows(0);
      setLoading(false);
      return;
    }
    setTotalRows(count || 0);
    const appRows = (data || []) as any[];
    const applicationIds = appRows.map((row) => row.id);
    const { data: historyRows, error: historyError } = applicationIds.length
      ? await supabase.from('professional_service_application_status_history')
          .select('id,application_id,from_status,to_status,admin_note,actor_role,created_at')
          .in('application_id', applicationIds)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
      : { data: [] as any[], error: null };
    if (historyError) setError('Antrean dimuat, tetapi riwayat perubahan status gagal dimuat. Periksa migrasi riwayat status dan izin baca.');
    setStatusHistory((historyRows || []).reduce((acc: Record<string, StatusHistoryEntry[]>, entry: StatusHistoryEntry) => {
      (acc[entry.application_id] ||= []).push(entry);
      return acc;
    }, {}));
    const ids = [...new Set(appRows.map((row) => row.applicant_id))];
    const { data: profiles, error: profileQueryError } = ids.length
      ? await supabase.from('professional_provider_profiles').select('user_id,display_name,avatar_url,city,is_profile_complete').in('user_id', ids)
      : { data: [] as any[], error: null };
    if (profileQueryError) {
      setError('Pengajuan berhasil dimuat, tetapi data profil profesional gagal dimuat. Periksa izin baca professional_provider_profiles sebelum melakukan review.');
    }
    const profileMap = new Map((profiles || []).map((profile: any) => [profile.user_id, profile]));
    const hydrated = await Promise.all(appRows.map(async (row) => {
      const subcategory = Array.isArray(row.subcategory) ? row.subcategory[0] : row.subcategory;
      const credential = row.credential_document_path
        ? await supabase.storage.from('professional-service-documents').createSignedUrl(row.credential_document_path, 300)
        : null;
      const supporting = row.supporting_document_path
        ? await supabase.storage.from('professional-service-documents').createSignedUrl(row.supporting_document_path, 300)
        : null;
      return {
        ...row,
        subcategory,
        provider: profileMap.get(row.applicant_id),
        credential_url: credential?.data?.signedUrl || null,
        supporting_url: supporting?.data?.signedUrl || null,
        credential_url_error: !!row.credential_document_path && !!credential?.error,
        supporting_url_error: !!row.supporting_document_path && !!supporting?.error,
      };
    }));
    setRows(hydrated as ApplicationRow[]);
    const { data: pendingChangeRows, error: pendingChangeError } = await supabase
      .from('professional_provider_profile_pending_changes')
      .select('provider_id,display_name,city,headline,bio,updated_at')
      .order('updated_at', { ascending: false });
    if (pendingChangeError) {
      setError('Antrean perubahan profil gagal dimuat. Pastikan migrasi perubahan profil sudah diterapkan.');
      setPendingProfileChanges([]);
    } else {
      const changeProviderIds = (pendingChangeRows || []).map((row: any) => row.provider_id);
      const { data: currentProfiles, error: currentProfilesError } = changeProviderIds.length
        ? await supabase.from('professional_provider_profiles')
            .select('user_id,display_name,city,headline,bio')
            .in('user_id', changeProviderIds)
        : { data: [] as any[], error: null };
      if (currentProfilesError) {
        setError('Data profil utama untuk antrean perubahan gagal dimuat.');
        setPendingProfileChanges([]);
      } else {
        const currentMap = new Map((currentProfiles || []).map((row: any) => [row.user_id, row]));
        setPendingProfileChanges((pendingChangeRows || []).map((row: any) => ({
          ...row,
          current_profile: currentMap.get(row.provider_id),
        })));
      }
    }
    const { data: pendingProfiles, error: pendingProfilesError } = await supabase
      .from('professional_provider_profiles')
      .select('user_id,display_name,avatar_url,city,headline,bio,is_profile_complete,review_status,updated_at,professional_talent_services(id,approval_status,is_active)')
      .eq('review_status', 'pending_review')
      .eq('is_profile_complete', true)
      .order('updated_at', { ascending: false });
    if (pendingProfilesError) {
      setError('Antrean aplikasi dimuat, tetapi antrean pemeriksaan ulang profil gagal dimuat.');
      setProfileRows([]);
    } else {
      const uniqueProfiles = new Map<string, ProfileReviewRow>();
      (pendingProfiles || []).forEach((profile: any) => uniqueProfiles.set(profile.user_id, {
        ...profile,
        professional_talent_services: Array.isArray(profile.professional_talent_services)
          ? profile.professional_talent_services
          : profile.professional_talent_services ? [profile.professional_talent_services] : [],
      }));
      const nextProfiles = [...uniqueProfiles.values()];
      setProfileRows(nextProfiles);
      const providerIds = nextProfiles.map((profile) => profile.user_id);
      const { data: changeRows, error: changeHistoryError } = providerIds.length
        ? await supabase.from('professional_provider_profile_change_audit')
            .select('id,provider_id,actor_id,changed_fields,before_values,after_values,changed_at')
            .in('provider_id', providerIds)
            .order('changed_at', { ascending: false })
        : { data: [] as any[], error: null };
      if (changeHistoryError) {
        setError('Antrean profil dimuat, tetapi riwayat perubahan sebelum/sesudah gagal dimuat.');
        setProfileChangeHistory({});
      } else {
        setProfileChangeHistory((changeRows || []).reduce((acc: Record<string, ProfileChangeAuditEntry[]>, entry: ProfileChangeAuditEntry) => {
          (acc[entry.provider_id] ||= []).push(entry);
          return acc;
        }, {}));
      }
    }
    } catch (loadError) {
      console.error('Failed to load professional services admin queues:', loadError);
      setError('Antrean Jasa Profesional gagal dimuat karena gangguan tak terduga. Coba muat ulang.');
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    const lastPage = Math.max(0, Math.ceil(totalRows / PAGE_SIZE) - 1);
    if (!loading && page > lastPage) setPage(lastPage);
  }, [loading, page, totalRows]);

  useEffect(() => {
    if (isAuthLoading) return;
    const check = async () => {
      if (role !== 'admin' || !adminAccess) { setAuthorized(false); setLoading(false); return; }
      const canReview = adminAccess.isSuperAdmin || adminAccess.permissions.includes('talent');
      setAuthorized(canReview);
      if (canReview) await load();
      else setLoading(false);
    };
    void check();
  }, [role, adminAccess, isAuthLoading, load]);

  const openPrivateDocument = async (row: ApplicationRow, kind: 'credential' | 'supporting') => {
    const path = kind === 'credential' ? row.credential_document_path : row.supporting_document_path;
    if (!path || openingDocument) return;
    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      setError('Browser memblokir tab dokumen. Izinkan pop-up untuk membuka dokumen verifikasi.');
      return;
    }
    popup.opener = null;
    setOpeningDocument(`${row.id}:${kind}`);
    setError('');
    try {
      const { data, error: signedUrlError } = await supabase.storage
        .from('professional-service-documents')
        .createSignedUrl(path, 300);
      if (signedUrlError || !data?.signedUrl) {
        popup.close();
        throw new Error('Tautan aman dokumen gagal dibuat. Muat ulang antrean atau periksa izin Storage.');
      }
      popup.location.replace(data.signedUrl);
    } catch (err) {
      popup.close();
      setError(err instanceof Error ? err.message : 'Dokumen tidak dapat dibuka.');
    } finally {
      setOpeningDocument(null);
    }
  };

  const review = async (id: string, decision: 'under_review' | 'approved' | 'rejected' | 'needs_revision') => {
    const application = rows.find((row) => row.id === id);
    if (decision === 'approved' && application) {
      const requiredCredentialMissing = ['credential', 'license'].includes(application.subcategory?.verification_level)
        && (!application.credential_document_path || !application.credential_url || application.credential_url_error);
      const attachedEvidenceUnavailable =
        (!!application.credential_document_path && (!application.credential_url || application.credential_url_error))
        || (!!application.supporting_document_path && (!application.supporting_url || application.supporting_url_error));
      if (requiredCredentialMissing || attachedEvidenceUnavailable) {
        setError('Persetujuan diblokir: dokumen yang diwajibkan atau dilampirkan belum dapat dibuka melalui tautan aman. Periksa akses Storage dan muat ulang antrean sebelum menyetujui.');
        return;
      }
    }
    setActingId(id);
    setError('');
    try {
      const { error: actionError } = await supabase.rpc('admin_review_professional_service_application', {
        p_application_id: id,
        p_decision: decision,
        p_admin_note: notes[id] || null,
        p_verification_note: verificationNotes[id] || null,
      });
      if (actionError) {
        setError(actionError.message);
      } else {
        setNotes((current) => ({ ...current, [id]: '' }));
        setVerificationNotes((current) => ({ ...current, [id]: '' }));
        await load();
      }
    } catch (actionError) {
      console.error('Professional service application review failed:', actionError);
      setError('Keputusan gagal disimpan karena gangguan jaringan atau server. Silakan coba lagi.');
    } finally {
      setActingId(null);
    }
  };

  const reviewProfileChange = async (providerId: string, decision: 'approved' | 'rejected') => {
    const note = (profileChangeReviewNotes[providerId] || '').trim();
    if (note.length < 20) {
      setError('Catatan pemeriksaan perubahan profil wajib minimal 20 karakter.');
      return;
    }
    setActingProfileId(providerId);
    setError('');
    try {
      const { error: actionError } = await supabase.rpc('admin_review_professional_provider_profile_change', {
        p_provider_id: providerId,
        p_decision: decision,
        p_review_note: note,
      });
      if (actionError) setError(actionError.message);
      else {
        setProfileChangeReviewNotes((current) => ({ ...current, [providerId]: '' }));
        await load();
      }
    } catch (actionError) {
      console.error('Professional provider profile change review failed:', actionError);
      setError('Keputusan perubahan profil gagal disimpan. Silakan coba lagi.');
    } finally {
      setActingProfileId(null);
    }
  };

  const reviewProfile = async (providerId: string, decision: 'approved' | 'suspended') => {
    const note = (profileReviewNotes[providerId] || '').trim();
    if (note.length < 20) {
      setError('Catatan pemeriksaan ulang profil wajib minimal 20 karakter.');
      return;
    }
    setActingProfileId(providerId);
    setError('');
    try {
      const { error: actionError } = await supabase.rpc('admin_review_professional_provider_profile', {
        p_provider_id: providerId,
        p_decision: decision,
        p_review_note: note,
      });
      if (actionError) {
        setError(actionError.message);
      } else {
        setProfileReviewNotes((current) => ({ ...current, [providerId]: '' }));
        await load();
      }
    } catch (actionError) {
      console.error('Professional provider profile review failed:', actionError);
      setError('Pemeriksaan ulang profil gagal disimpan karena gangguan jaringan atau server. Silakan coba lagi.');
    } finally {
      setActingProfileId(null);
    }
  };

  if (isAuthLoading || authorized === null) return <div className="yuku-admin-professional-services-state min-h-[50vh] p-8 text-center text-sm text-slate-500"><div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">Memeriksa akses admin...</div></div>;
  if (!authorized) return <div className="yuku-admin-professional-services-state min-h-[60vh] bg-[#F4F4F6] px-4 py-12 text-center"><div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><ShieldCheck className="mx-auto h-9 w-9 text-rose-500"/><h1 className="mt-3 text-lg font-extrabold text-slate-900">Akses dibatasi</h1><p className="mt-2 text-xs text-slate-500">Halaman ini hanya untuk admin Talent atau Super Admin.</p><button onClick={() => onNavigate('/admin')} className="mt-5 min-h-[44px] rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white">Kembali ke Admin</button></div></div>;

  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));

  return (
    <main className="yuku-admin-professional-services w-full min-w-0 min-h-screen bg-[#F7F7F8] pb-10">
      <header className="bg-gradient-to-br from-[#3D1174] to-[#5416B8] px-4 py-6 text-white"><div className="mx-auto max-w-5xl">
        <button onClick={() => onNavigate('/admin')} className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-violet-100"><ArrowLeft className="h-4 w-4"/> Kembali ke Admin</button>
        <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-violet-200">YUKU Admin · Talent</p><h1 className="mt-1 text-xl font-extrabold">Review Jasa Profesional</h1><p className="mt-2 text-xs text-violet-100">Periksa dokumen dan kelayakan layanan sebelum dipublikasikan.</p></div><button onClick={() => void load()} disabled={loading} className="rounded-xl bg-white/15 p-3"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}/></button></div>
      </div></header>
      <div className="mx-auto max-w-5xl px-3 sm:px-4">
        <nav aria-label="Antrean review jasa profesional" className="-mt-4 mb-3 grid grid-cols-1 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 sm:grid-cols-3">
          <button type="button" aria-pressed={activeQueue === 'applications'} onClick={() => setActiveQueue('applications')} className={`min-h-[48px] rounded-xl px-3 py-3 text-left text-xs font-bold leading-snug sm:text-center ${activeQueue === 'applications' ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-700'}`}>Pengajuan Jasa</button>
          <button type="button" aria-pressed={activeQueue === 'profiles'} onClick={() => setActiveQueue('profiles')} className={`min-h-[48px] rounded-xl px-3 py-3 text-left text-xs font-bold leading-snug sm:text-center ${activeQueue === 'profiles' ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-700'}`}>Review Profil Penyedia ({profileRows.length})</button>
          <button type="button" aria-pressed={activeQueue === 'profile_changes'} onClick={() => setActiveQueue('profile_changes')} className={`min-h-[48px] rounded-xl px-3 py-3 text-left text-xs font-bold leading-snug sm:text-center ${activeQueue === 'profile_changes' ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-700'}`}>Perubahan Profil ({pendingProfileChanges.length})</button>
        </nav>
        {error && <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"><AlertCircle className="h-4 w-4"/>{error}</div>}
        {activeQueue === 'profile_changes' ? (
          loading ? <div className="py-12 text-center text-xs text-slate-500">Memuat usulan perubahan profil...</div> :
          pendingProfileChanges.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-slate-300"/><p className="mt-2 text-sm font-bold text-slate-800">Tidak ada perubahan profil yang menunggu pemeriksaan</p></div> :
          <div className="space-y-4">{pendingProfileChanges.map((change) => <article key={change.provider_id} className="rounded-2xl border border-violet-100 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-extrabold text-slate-900">{change.current_profile?.display_name || 'Penyedia Jasa Profesional'}</p><p className="mt-1 text-xs text-slate-500">Usulan dikirim {new Date(change.updated_at).toLocaleString('id-ID')}</p></div><span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">Menunggu review</span></div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">{([{key:'display_name',label:'Nama tampilan'},{key:'city',label:'Kota'},{key:'headline',label:'Judul keahlian'},{key:'bio',label:'Tentang penyedia'}] as const).map((field) => <div key={field.key} className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{field.label}</p><p className="mt-1 text-xs text-rose-700">Saat ini: {change.current_profile?.[field.key] || 'Kosong'}</p><p className="mt-1 whitespace-pre-line break-words text-xs font-semibold text-slate-800">Usulan: {change[field.key]}</p></div>)}</div>
            <label className="mt-4 block text-xs font-bold text-slate-700">Catatan pemeriksaan (wajib, minimal 20 karakter)<textarea rows={3} value={profileChangeReviewNotes[change.provider_id] || ''} onChange={(e) => setProfileChangeReviewNotes((current) => ({ ...current, [change.provider_id]: e.target.value }))} maxLength={2000} placeholder="Catat hasil pemeriksaan perubahan profil..." className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/></label>
            <div className="mt-3 flex flex-wrap gap-2"><button disabled={!!actingProfileId || (profileChangeReviewNotes[change.provider_id] || '').trim().length < 20} onClick={() => void reviewProfileChange(change.provider_id,'approved')} className="rounded-lg bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white disabled:opacity-40"><CheckCircle2 className="mr-1 inline h-3 w-3"/> Setujui perubahan</button><button disabled={!!actingProfileId || (profileChangeReviewNotes[change.provider_id] || '').trim().length < 20} onClick={() => void reviewProfileChange(change.provider_id,'rejected')} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800 disabled:opacity-40"><XCircle className="mr-1 inline h-3 w-3"/> Tolak perubahan</button></div>
            {actingProfileId === change.provider_id && <p className="mt-2 flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3 w-3 animate-spin"/> Menyimpan keputusan...</p>}
          </article>)}</div>
        ) : activeQueue === 'profiles' ? (
          loading ? <div className="py-12 text-center text-xs text-slate-500">Memuat antrean profil...</div> :
          profileRows.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-slate-300"/><p className="mt-2 text-sm font-bold text-slate-800">Tidak ada profil penyedia yang menunggu pemeriksaan</p><p className="mt-1 text-xs text-slate-500">Antrean ini mencakup pendaftaran penyedia baru dan pemeriksaan ulang profil. Profil baru tetap dapat diperiksa sebelum mengajukan layanan pertama.</p></div> :
          <div className="space-y-3">{profileRows.map((profile) => (
            <article key={profile.user_id} className="rounded-2xl border border-amber-200 bg-white p-3 shadow-sm sm:p-4">
              <div className="flex items-start gap-3">
                {profile.avatar_url ? <img src={profile.avatar_url} alt="" className="h-14 w-14 rounded-xl object-cover"/> : <div className="h-14 w-14 rounded-xl bg-violet-50"/>}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-slate-900">{profile.display_name}</p>
                  <p className="mt-1 text-xs text-slate-600">{profile.city || 'Kota belum diisi'} · {profile.headline || 'Headline belum diisi'}</p>
                  <p className="mt-1 text-xs text-amber-700">Profil berubah pada {new Date(profile.updated_at).toLocaleString('id-ID')} · {profile.professional_talent_services.length} layanan terkait</p>
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">Perlu diperiksa</span>
              </div>
              <div className="mt-3 rounded-xl bg-slate-50 p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Bio saat ini</p>
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">{profile.bio || 'Belum ada bio.'}</p>
              </div>
              {profileChangeHistory[profile.user_id]?.length ? <div className="mt-3 rounded-xl border border-violet-100 bg-violet-50/60 p-3"><p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-violet-900">Riwayat perubahan profil · sebelum / sesudah</p><ol className="space-y-3">{profileChangeHistory[profile.user_id].map((entry) => <li key={entry.id} className="border-b border-violet-100 pb-3 last:border-0 last:pb-0"><p className="text-xs font-semibold text-slate-600">{new Date(entry.changed_at).toLocaleString('id-ID')} · {entry.actor_id ? 'Akun pengguna' : 'Sistem / proses internal'}</p><div className="mt-2 space-y-2">{entry.changed_fields.map((field) => { const labels: Record<string,string> = { display_name: 'Nama tampilan', avatar_url: 'Foto profil', city: 'Kota', headline: 'Headline', bio: 'Bio' }; const formatValue = (value: unknown) => value === null || value === undefined || value === '' ? 'Kosong' : field === 'avatar_url' ? String(value) : String(value); return <div key={field} className="rounded-lg bg-white p-2"><p className="text-xs font-bold text-slate-700">{labels[field] || field}</p><p className="mt-1 break-words text-xs text-rose-700">Sebelum: {formatValue(entry.before_values[field])}</p><p className="mt-0.5 break-words text-xs text-emerald-700">Sesudah: {formatValue(entry.after_values[field])}</p></div>; })}</div></li>)}</ol></div> : <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">Belum ada snapshot perubahan yang tercatat sejak fitur audit diaktifkan.</p>}
              <label className="mt-4 block text-xs font-bold text-slate-700">Catatan pemeriksaan internal (wajib, minimal 20 karakter)
                <textarea rows={3} value={profileReviewNotes[profile.user_id] || ''} onChange={(e) => setProfileReviewNotes((current) => ({ ...current, [profile.user_id]: e.target.value }))} maxLength={2000} placeholder="Catat hasil pemeriksaan nama tampilan, foto, kota, headline, dan bio..." className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/>
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button disabled={!!actingProfileId || (profileReviewNotes[profile.user_id] || '').trim().length < 20} onClick={() => void reviewProfile(profile.user_id,'approved')} className="rounded-lg bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white disabled:opacity-40"><CheckCircle2 className="mr-1 inline h-3 w-3"/> Setujui profil</button>
                <button disabled={!!actingProfileId || (profileReviewNotes[profile.user_id] || '').trim().length < 20} onClick={() => void reviewProfile(profile.user_id,'suspended')} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-800 disabled:opacity-40"><XCircle className="mr-1 inline h-3 w-3"/> Tangguhkan profil</button>
              </div>
              {actingProfileId === profile.user_id && <p className="mt-2 flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3 w-3 animate-spin"/> Menyimpan hasil pemeriksaan...</p>}
            </article>
          ))}</div>
        ) : (
        <>
        <div className="-mt-4 flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          {['pending','under_review','needs_revision','approved','rejected','all'].map((value) => <button key={value} onClick={() => { setFilter(value); setPage(0); }} className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${filter === value ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-600'}`}>{({pending:'Menunggu',under_review:'Diproses',needs_revision:'Perlu revisi',approved:'Disetujui',rejected:'Ditolak',all:'Semua'} as Record<string,string>)[value]}</button>)}
        </div>
        {loading ? <div className="py-12 text-center text-xs text-slate-500">Memuat pengajuan...</div> : rows.length === 0 ? <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-10 text-center"><FileText className="mx-auto h-8 w-8 text-slate-300"/><p className="mt-2 text-sm font-bold text-slate-800">Tidak ada pengajuan</p></div> : (
          <div className="mt-4 space-y-3">{rows.map((row) => (
            <article key={row.id} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">{row.provider?.avatar_url ? <img src={row.provider.avatar_url} alt="" className="h-12 w-12 rounded-xl object-cover"/> : <div className="h-12 w-12 rounded-xl bg-violet-50"/>}<div><p className="text-sm font-extrabold text-slate-900">{row.provider?.display_name || 'Profil profesional tidak ditemukan'}</p><p className="mt-0.5 text-xs text-slate-500">{row.provider?.city || row.service_city} · {row.provider?.is_profile_complete ? 'Profil profesional lengkap' : 'Profil profesional belum lengkap'}</p></div></div>
                <span className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-800">{({pending:'Menunggu',under_review:'Sedang diperiksa',needs_revision:'Perlu revisi',approved:'Disetujui',rejected:'Ditolak'} as Record<string,string>)[row.status] || row.status}</span>
              </div>
              <div className="mt-4"><p className="text-xs font-bold uppercase tracking-wide text-violet-700">{row.subcategory?.category?.title}</p><h2 className="mt-1 text-base font-extrabold text-slate-900">{row.subcategory?.title}</h2><p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-600">{row.service_description}</p></div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600"><span className="rounded-full bg-slate-100 px-2.5 py-1">{row.experience_years} tahun pengalaman</span><span className="rounded-full bg-slate-100 px-2.5 py-1">{row.service_city}</span><span className="rounded-full bg-slate-100 px-2.5 py-1">{row.delivery_modes.join(' / ')}</span><span className="rounded-full bg-slate-100 px-2.5 py-1">{formatProfessionalRate(row.rate_amount, row.pricing_unit)}</span></div>
              <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-950"><strong>Checklist verifikasi khusus {row.subcategory?.title}:</strong><ul className="mt-1 list-disc space-y-1 pl-4">{getProfessionalVerificationGuide(row.subcategory_id).reviewer.map((item, index) => <li key={index}>{item}</li>)}</ul><p className="mt-2 text-amber-800">Tier minimum: {row.subcategory?.verification_level}. Checklist ini panduan pemeriksaan; Admin tetap wajib memastikan aturan dan kewenangan yang berlaku.</p></div>
              <div className="mt-3 flex flex-wrap gap-2">{row.credential_document_path && <button type="button" disabled={!!openingDocument} onClick={() => void openPrivateDocument(row, 'credential')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-violet-700 disabled:opacity-50"><FileText className="h-3 w-3"/> {openingDocument === `${row.id}:credential` ? 'Membuka...' : 'Dokumen kompetensi'} <ExternalLink className="h-3 w-3"/></button>}{row.supporting_document_path && <button type="button" disabled={!!openingDocument} onClick={() => void openPrivateDocument(row, 'supporting')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-violet-700 disabled:opacity-50"><FileText className="h-3 w-3"/> {openingDocument === `${row.id}:supporting` ? 'Membuka...' : 'Dokumen pendukung'} <ExternalLink className="h-3 w-3"/></button>}{(row.credential_url_error || row.supporting_url_error) && <span role="alert" className="text-xs font-semibold text-rose-700">Pemeriksaan akses awal gagal. Coba buka ulang dokumen atau muat ulang antrean.</span>}{!row.credential_document_path && !row.supporting_document_path && <span className="text-xs text-slate-500">Tidak ada dokumen lampiran.</span>}</div>
              <label className="mt-4 block text-xs font-bold text-slate-700">Catatan verifikasi internal (wajib saat menyetujui)<textarea rows={3} value={verificationNotes[row.id] || ''} onChange={(e) => setVerificationNotes((current) => ({ ...current, [row.id]: e.target.value }))} maxLength={2000} placeholder="Catat apa yang diperiksa: identitas, penerbit dokumen, kecocokan nama, masa berlaku, ruang lingkup izin, atau referensi kerja. Minimal 20 karakter." className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/></label>
              <label className="mt-3 block text-xs font-bold text-slate-700">Catatan untuk pemohon<textarea rows={2} value={notes[row.id] || ''} onChange={(e) => setNotes((current) => ({ ...current, [row.id]: e.target.value }))} maxLength={1000} placeholder="Alasan revisi atau informasi yang perlu diketahui pemohon..." className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/></label>
              {row.admin_note && <p className="mt-2 text-xs text-slate-500">Catatan sebelumnya: {row.admin_note}</p>}{statusHistory[row.id]?.length > 0 && <div className="mt-4 rounded-xl bg-slate-50 p-3"><p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-500">Riwayat status</p><ol className="space-y-3">{statusHistory[row.id].map((entry, index) => <li key={entry.id} className="relative pl-4"><span className={`absolute left-0 top-1.5 h-2 w-2 rounded-full ${index === statusHistory[row.id].length - 1 ? 'bg-violet-600' : 'bg-slate-300'}`}/><p className="text-xs font-bold text-slate-800">{entry.from_status ? statusLabels[entry.from_status] + ' → ' : 'Pengajuan dibuat · '}{statusLabels[entry.to_status] || entry.to_status}</p><p className="mt-0.5 text-xs text-slate-500">{new Date(entry.created_at).toLocaleString('id-ID')} · {entry.actor_role === 'admin' ? 'Admin YUKU' : entry.actor_role === 'applicant' ? 'Pemohon' : 'Sistem'}</p>{entry.admin_note && <p className="mt-1 text-xs text-slate-600">Catatan: {entry.admin_note}</p>}</li>)}</ol></div>}
              {row.status !== 'approved' && row.status !== 'rejected' && <div className="mt-3 flex flex-wrap gap-2">
                <button disabled={!!actingId} onClick={() => void review(row.id,'under_review')} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"><Clock3 className="mr-1 inline h-3 w-3"/> Tandai diproses</button>
                <button disabled={!!actingId} onClick={() => void review(row.id,'needs_revision')} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 disabled:opacity-50">Minta revisi</button>
                <button disabled={!!actingId || !row.provider?.is_profile_complete || (verificationNotes[row.id] || '').trim().length < 20 || ((row.subcategory?.verification_level === 'license' || row.subcategory?.verification_level === 'credential') && (!row.credential_document_path || !row.credential_url || row.credential_url_error)) || (!!row.credential_document_path && (!row.credential_url || row.credential_url_error)) || (row.subcategory?.verification_level === 'reference' && (!row.supporting_document_path || !row.supporting_url || row.supporting_url_error)) || (!!row.supporting_document_path && (!row.supporting_url || row.supporting_url_error))} onClick={() => void review(row.id,'approved')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40"><CheckCircle2 className="mr-1 inline h-3 w-3"/> Setujui & tampilkan</button>
                <button disabled={!!actingId} onClick={() => void review(row.id,'rejected')} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><XCircle className="mr-1 inline h-3 w-3"/> Tolak</button>
              </div>}
              {actingId === row.id && <p className="mt-2 flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3 w-3 animate-spin"/> Menyimpan keputusan...</p>}
            </article>
          ))}</div>
        )}
        {!loading && totalRows > 0 && <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">Menampilkan {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalRows)} dari {totalRows} pengajuan</p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page === 0 || loading} onClick={() => setPage((current) => Math.max(0, current - 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">Sebelumnya</button>
            <span className="text-xs font-semibold text-slate-600">{page + 1}/{totalPages}</span>
            <button type="button" disabled={page + 1 >= totalPages || loading} onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">Berikutnya</button>
          </div>
        </div>}
        </>
        )}
      </div>
    </main>
  );
};

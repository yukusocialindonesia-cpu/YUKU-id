import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck, FileText, CheckCircle2, XCircle, Clock3, RefreshCw, AlertCircle, ExternalLink, Loader2, Banknote } from 'lucide-react';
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
  pending_change?: { display_name: string; city: string; headline: string; bio: string; updated_at: string };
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
interface ProfessionalPayoutRow { id: string; payout_number: string; provider_id: string; amount: number; payout_status: string; bank_name: string; bank_account_number: string; bank_account_holder_name: string; created_at: string; payout_reference: string | null; admin_note: string | null; provider_name?: string; }
interface ProfessionalPayoutHistory { id: string; payout_request_id: string; actor_role: string; from_status: string | null; to_status: string; transfer_reference: string | null; note: string | null; created_at: string; }
interface Props { onNavigate: (path: AppRoute) => void; }
const statusLabels: Record<string, string> = { pending: 'Menunggu', under_review: 'Sedang diperiksa', needs_revision: 'Perlu revisi', approved: 'Disetujui', rejected: 'Ditolak' };

export const AdminProfessionalServicesPage: React.FC<Props> = ({ onNavigate }) => {
  const { role, adminAccess, isAuthLoading } = useAuth();
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [rows, setRows] = useState<ApplicationRow[]>([]);
  const [profileRows, setProfileRows] = useState<ProfileReviewRow[]>([]);
  const [profileChangeHistory, setProfileChangeHistory] = useState<Record<string, ProfileChangeAuditEntry[]>>({});
  const [profileReviewNotes, setProfileReviewNotes] = useState<Record<string, string>>({});
  const [activeQueue, setActiveQueue] = useState<'applications' | 'profiles' | 'payouts'>('applications');
  const [payoutRows, setPayoutRows] = useState<ProfessionalPayoutRow[]>([]);
  const [payoutHistory, setPayoutHistory] = useState<Record<string, ProfessionalPayoutHistory[]>>({});
  const [payoutNotes, setPayoutNotes] = useState<Record<string, string>>({});
  const [payoutReferences, setPayoutReferences] = useState<Record<string, string>>({});
  const [actingPayoutId, setActingPayoutId] = useState<string | null>(null);
  const [payoutLoading, setPayoutLoading] = useState(false);
  const [payoutError, setPayoutError] = useState('');
  const [actingProfileId, setActingProfileId] = useState<string | null>(null);
  const [statusHistory, setStatusHistory] = useState<Record<string, StatusHistoryEntry[]>>({});
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [verificationNotes, setVerificationNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState('pending');
  const [page, setPage] = useState(0);
  const [totalRows, setTotalRows] = useState(0);
  const [error, setError] = useState('');
  const PAGE_SIZE = 20;
  const canReviewTalent = role === 'admin' && !!adminAccess && (adminAccess.isSuperAdmin || adminAccess.permissions.includes('talent'));
  const canReviewFinance = role === 'admin' && !!adminAccess && (adminAccess.isSuperAdmin || adminAccess.permissions.includes('finance'));

  const load = useCallback(async () => {
    if (!canReviewTalent) { setRows([]); setProfileRows([]); setLoading(false); return; }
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
    const { data: pendingProfiles, error: pendingProfilesError } = await supabase
      .from('professional_provider_profiles')
      .select('user_id,display_name,avatar_url,city,headline,bio,is_profile_complete,review_status,updated_at,professional_talent_services!inner(id,approval_status,is_active)')
      .eq('review_status', 'pending_review')
      .eq('is_profile_complete', true)
      .in('professional_talent_services.approval_status', ['approved', 'suspended'])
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
      let nextProfiles = [...uniqueProfiles.values()];
      const { data: pendingChanges, error: pendingChangesError } = await supabase
        .from('professional_provider_profile_pending_changes')
        .select('provider_id,display_name,city,headline,bio,updated_at')
        .order('updated_at', { ascending: false });
      if (pendingChangesError) {
        setError('Antrean perubahan profil belum dapat dimuat. Pastikan migrasi usulan perubahan profil sudah diterapkan.');
      } else if (pendingChanges?.length) {
        const pendingIds = pendingChanges.map((item: any) => item.provider_id);
        const { data: pendingProviderProfiles, error: pendingProviderError } = await supabase
          .from('professional_provider_profiles')
          .select('user_id,display_name,avatar_url,city,headline,bio,is_profile_complete,review_status,updated_at')
          .in('user_id', pendingIds);
        if (pendingProviderError) {
          setError('Usulan perubahan ditemukan, tetapi data profil pemiliknya gagal dimuat.');
        } else {
          const merged = new Map(nextProfiles.map((item) => [item.user_id, item]));
          (pendingProviderProfiles || []).forEach((profile: any) => {
            const current = merged.get(profile.user_id) || {
              ...profile,
              professional_talent_services: [],
            };
            const proposal = pendingChanges.find((item: any) => item.provider_id === profile.user_id);
            if (proposal) current.pending_change = {
              display_name: proposal.display_name,
              city: proposal.city,
              headline: proposal.headline,
              bio: proposal.bio,
              updated_at: proposal.updated_at,
            };
            merged.set(profile.user_id, current);
          });
          nextProfiles = [...merged.values()];
        }
      }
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
  }, [filter, page, canReviewTalent]);

  const loadPayouts = useCallback(async () => {
    if (!canReviewFinance) return;
    setPayoutLoading(true); setPayoutError('');
    const { data, error: queryError } = await supabase.from('professional_provider_payout_requests')
      .select('id,payout_number,provider_id,amount,payout_status,bank_name,bank_account_number,bank_account_holder_name,created_at,payout_reference,admin_note')
      .order('created_at', { ascending: false }).limit(100);
    if (queryError) {
      setPayoutRows([]);
      setPayoutError('Antrean pencairan tidak dapat dimuat. Pastikan migrasi ledger dan izin Finance sudah aktif.');
      setPayoutLoading(false);
      return;
    }
    const raw = (data || []) as ProfessionalPayoutRow[];
    const providerIds = [...new Set(raw.map(row => row.provider_id))];
    const [{ data: profiles, error: profilesError }, { data: history, error: historyError }] = await Promise.all([
      providerIds.length ? supabase.from('professional_provider_profiles').select('user_id,display_name').in('user_id', providerIds) : Promise.resolve({ data: [], error: null } as any),
      raw.length ? supabase.from('professional_provider_payout_status_history').select('id,payout_request_id,actor_role,from_status,to_status,transfer_reference,note,created_at').in('payout_request_id', raw.map(row => row.id)).order('created_at', { ascending: true }) : Promise.resolve({ data: [], error: null } as any),
    ]);
    if (profilesError || historyError) setPayoutError('Data antrean dimuat, tetapi nama penyedia atau riwayat audit belum berhasil dimuat.');
    const names = new Map<string, string>((profiles || []).map((item: any) => [String(item.user_id), String(item.display_name)] as [string, string]));
    setPayoutRows(raw.map(row => ({ ...row, provider_name: names.get(row.provider_id) || 'Penyedia Profesional' })));
    setPayoutHistory((history || []).reduce((acc: Record<string, ProfessionalPayoutHistory[]>, item: ProfessionalPayoutHistory) => {
      (acc[item.payout_request_id] ||= []).push(item); return acc;
    }, {}));
    setPayoutLoading(false);
  }, [canReviewFinance]);

  const processPayout = async (row: ProfessionalPayoutRow, decision: 'processing' | 'completed' | 'rejected' | 'failed') => {
    const note = (payoutNotes[row.id] || '').trim();
    const reference = (payoutReferences[row.id] || '').trim();
    if ((decision === 'rejected' || decision === 'failed') && note.length < 10) { setPayoutError('Catatan penolakan/kegagalan minimal 10 karakter.'); return; }
    if (decision === 'completed' && reference.length < 4) { setPayoutError('Referensi transfer wajib diisi minimal 4 karakter.'); return; }
    setActingPayoutId(row.id); setPayoutError('');
    const { error: actionError } = await supabase.rpc('admin_process_professional_provider_payout', {
      p_payout_request_id: row.id,
      p_decision: decision,
      p_transfer_reference: reference || null,
      p_admin_note: note || null,
    });
    if (actionError) setPayoutError(actionError.message);
    else {
      setPayoutNotes(current => ({ ...current, [row.id]: '' }));
      setPayoutReferences(current => ({ ...current, [row.id]: '' }));
      await loadPayouts();
    }
    setActingPayoutId(null);
  };

  useEffect(() => {
    const lastPage = Math.max(0, Math.ceil(totalRows / PAGE_SIZE) - 1);
    if (!loading && page > lastPage) setPage(lastPage);
  }, [loading, page, totalRows]);

  useEffect(() => {
    if (isAuthLoading) return;
    const canAccess = canReviewTalent || canReviewFinance;
    setAuthorized(canAccess);
    if (!canAccess) { setLoading(false); return; }
    if (!canReviewTalent) { setActiveQueue('payouts'); setLoading(false); }
    if (canReviewTalent) void load();
    if (canReviewFinance) void loadPayouts();
  }, [isAuthLoading, canReviewTalent, canReviewFinance, load, loadPayouts]);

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

  const reviewPendingProfileChange = async (providerId: string, decision: 'approved' | 'rejected') => {
    const note = (profileReviewNotes[providerId] || '').trim();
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
        setProfileReviewNotes((current) => ({ ...current, [providerId]: '' }));
        await load();
      }
    } catch (actionError) {
      console.error('Professional provider pending profile change review failed:', actionError);
      setError('Keputusan perubahan profil gagal disimpan. Coba muat ulang dan periksa kembali.');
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
  if (!authorized) return <div className="yuku-admin-professional-services-state min-h-[60vh] bg-[#F4F4F6] px-4 py-12 text-center"><div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><ShieldCheck className="mx-auto h-9 w-9 text-rose-500"/><h1 className="mt-3 text-lg font-extrabold text-slate-900">Akses dibatasi</h1><p className="mt-2 text-xs text-slate-500">Halaman ini hanya untuk admin Talent, Finance, atau Super Admin.</p><button onClick={() => onNavigate('/admin')} className="mt-5 min-h-[44px] rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white">Kembali ke Admin</button></div></div>;

  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));

  return (
    <main className="w-full min-w-0 min-h-screen bg-[#F7F7F8] pb-12">
      <header className="bg-gradient-to-br from-[#3D1174] to-[#5416B8] px-4 py-6 text-white"><div className="mx-auto max-w-5xl">
        <button onClick={() => onNavigate('/admin')} className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-violet-100"><ArrowLeft className="h-4 w-4"/> Kembali ke Admin</button>
        <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-widest text-violet-200">YUKU Admin · Talent</p><h1 className="mt-1 text-xl font-extrabold">Review Jasa Profesional</h1><p className="mt-2 text-xs text-violet-100">Periksa dokumen dan kelayakan layanan sebelum dipublikasikan.</p></div><button onClick={() => { if (canReviewTalent) void load(); if (canReviewFinance) void loadPayouts(); }} disabled={loading || payoutLoading} className="rounded-xl bg-white/15 p-3"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}/></button></div>
      </div></header>
      <div className="mx-auto max-w-5xl px-4">
        <div className="mb-4 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
          {canReviewTalent && <><button onClick={() => setActiveQueue('applications')} className={`flex-1 rounded-xl px-3 py-3 text-xs font-bold ${activeQueue === 'applications' ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-600'}`}>Pengajuan Jasa</button>
          <button onClick={() => setActiveQueue('profiles')} className={`flex-1 rounded-xl px-3 py-3 text-xs font-bold ${activeQueue === 'profiles' ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-600'}`}>Review Ulang Profil ({profileRows.length})</button></>}
          {canReviewFinance && <button onClick={() => setActiveQueue('payouts')} className={`flex-1 rounded-xl px-3 py-3 text-xs font-bold ${activeQueue === 'payouts' ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-600'}`}>Pencairan Penyedia ({payoutRows.filter(row => ['requested','processing'].includes(row.payout_status)).length})</button>}
        </div>
        {error && <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"><AlertCircle className="h-4 w-4"/>{error}</div>}
        {activeQueue === 'payouts' ? (
          !canReviewFinance ? <div className="rounded-2xl bg-white p-8 text-center text-xs text-slate-500">Akses Finance diperlukan.</div> :
          payoutLoading ? <div className="py-12 text-center text-xs text-slate-500">Memuat antrean pencairan...</div> :
          payoutRows.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center"><Banknote className="mx-auto h-8 w-8 text-slate-300"/><p className="mt-2 text-sm font-bold text-slate-800">Belum ada permintaan pencairan</p><p className="mt-1 text-xs text-slate-500">Permintaan dari penyedia Jasa Profesional akan muncul di sini.</p></div> :
          <div className="space-y-4">{payoutRows.map(row => (
            <article key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-extrabold text-slate-900">{row.provider_name}</p><p className="mt-1 text-[10px] text-slate-500">{row.payout_number} · {new Date(row.created_at).toLocaleString('id-ID')}</p><p className="mt-2 text-xl font-extrabold text-violet-800">Rp {Number(row.amount).toLocaleString('id-ID')}</p></div><span className="rounded-full bg-amber-50 px-3 py-1.5 text-[10px] font-bold text-amber-900">{({requested:'Menunggu Finance',processing:'Sedang diproses',completed:'Selesai',rejected:'Ditolak',failed:'Gagal',cancelled:'Dibatalkan'} as Record<string,string>)[row.payout_status] || row.payout_status}</span></div>
              <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2"><div><p className="text-[10px] font-bold text-slate-500">Bank</p><p className="mt-1 text-slate-900">{row.bank_name}</p></div><div><p className="text-[10px] font-bold text-slate-500">Nomor rekening</p><p className="mt-1 text-slate-900">{row.bank_account_number}</p></div><div className="sm:col-span-2"><p className="text-[10px] font-bold text-slate-500">Nama pemilik rekening</p><p className="mt-1 text-slate-900">{row.bank_account_holder_name}</p></div></div>
              {row.payout_status === 'requested' || row.payout_status === 'processing' ? <>
                <label className="mt-3 block text-[10px] font-bold text-slate-700">Referensi transfer (wajib saat menandai selesai)<input value={payoutReferences[row.id] || ''} onChange={e => setPayoutReferences(current => ({...current,[row.id]:e.target.value}))} maxLength={200} placeholder="Nomor referensi / bukti transfer internal" className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/></label>
                <label className="mt-3 block text-[10px] font-bold text-slate-700">Catatan Admin (wajib untuk penolakan/kegagalan)<textarea rows={2} value={payoutNotes[row.id] || ''} onChange={e => setPayoutNotes(current => ({...current,[row.id]:e.target.value}))} maxLength={1000} placeholder="Alasan keputusan atau catatan rekonsiliasi..." className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/></label>
                <div className="mt-3 flex flex-wrap gap-2">
                  {row.payout_status === 'requested' && <button disabled={!!actingPayoutId} onClick={() => void processPayout(row,'processing')} className="rounded-lg bg-blue-700 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-40">Tandai diproses</button>}
                  {row.payout_status === 'processing' && <button disabled={!!actingPayoutId || (payoutReferences[row.id] || '').trim().length < 4} onClick={() => void processPayout(row,'completed')} className="rounded-lg bg-emerald-700 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-40">Konfirmasi transfer selesai</button>}
                  <button disabled={!!actingPayoutId || (payoutNotes[row.id] || '').trim().length < 10} onClick={() => void processPayout(row,'rejected')} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[10px] font-bold text-rose-800 disabled:opacity-40">Tolak permintaan</button>
                  {row.payout_status === 'processing' && <button disabled={!!actingPayoutId || (payoutNotes[row.id] || '').trim().length < 10} onClick={() => void processPayout(row,'failed')} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[10px] font-bold text-amber-900 disabled:opacity-40">Tandai gagal</button>}
                </div>
                {actingPayoutId === row.id && <p className="mt-2 text-[10px] text-slate-500">Menyimpan keputusan Finance...</p>}
              </> : <div className="mt-3 rounded-xl bg-slate-50 p-3 text-[10px] text-slate-600">{row.payout_reference ? 'Referensi transfer: '+row.payout_reference : ''}{row.admin_note ? ' · Catatan: '+row.admin_note : ''}</div>}
              {payoutHistory[row.id]?.length > 0 && <div className="mt-3 rounded-xl border border-slate-100 p-3"><p className="text-[10px] font-extrabold text-slate-600">Riwayat audit</p><ol className="mt-2 space-y-2">{payoutHistory[row.id].map(item => <li key={item.id} className="border-l-2 border-violet-200 pl-3"><p className="text-[10px] font-bold text-slate-800">{item.from_status ? item.from_status+' → ' : 'Dibuat · '}{item.to_status}</p><p className="text-[9px] text-slate-500">{new Date(item.created_at).toLocaleString('id-ID')} · {item.actor_role}</p>{item.transfer_reference && <p className="text-[9px] text-slate-600">Ref: {item.transfer_reference}</p>}{item.note && <p className="text-[9px] text-slate-600">Catatan: {item.note}</p>}</li>)}</ol></div>}
            </article>
          ))}</div>
        ) : activeQueue === 'profiles' ? (
          loading ? <div className="py-12 text-center text-xs text-slate-500">Memuat antrean profil...</div> :
          profileRows.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-slate-300"/><p className="mt-2 text-sm font-bold text-slate-800">Tidak ada profil yang menunggu pemeriksaan ulang</p><p className="mt-1 text-xs text-slate-500">Antrean ini menampilkan profil yang memiliki minimal satu layanan yang pernah disetujui, termasuk layanan yang sedang dinonaktifkan.</p></div> :
          <div className="space-y-4">{profileRows.map((profile) => (
            <article key={profile.user_id} className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex items-start gap-3">
                {profile.avatar_url ? <img src={profile.avatar_url} alt="" className="h-14 w-14 rounded-xl object-cover"/> : <div className="h-14 w-14 rounded-xl bg-violet-50"/>}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-slate-900">{profile.display_name}</p>
                  <p className="mt-1 text-xs text-slate-600">{profile.city || 'Kota belum diisi'} · {profile.headline || 'Headline belum diisi'}</p>
                  <p className="mt-1 text-[10px] text-amber-700">Profil berubah pada {new Date(profile.updated_at).toLocaleString('id-ID')} · {profile.professional_talent_services.length} listing sebelumnya disetujui</p>
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-800">Perlu diperiksa</span>
              </div>
              {profile.pending_change && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-[10px] font-extrabold uppercase tracking-wide text-amber-900">Usulan perubahan menunggu persetujuan</p>
                <p className="mt-1 text-[10px] text-amber-800">Dikirim {new Date(profile.pending_change.updated_at).toLocaleString('id-ID')}</p>
                <dl className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-lg bg-white p-2"><dt className="text-[10px] font-bold text-slate-500">Nama</dt><dd className="mt-1 break-words text-slate-900">{profile.pending_change.display_name}</dd></div>
                  <div className="rounded-lg bg-white p-2"><dt className="text-[10px] font-bold text-slate-500">Kota</dt><dd className="mt-1 break-words text-slate-900">{profile.pending_change.city}</dd></div>
                  <div className="rounded-lg bg-white p-2 sm:col-span-2"><dt className="text-[10px] font-bold text-slate-500">Headline</dt><dd className="mt-1 break-words text-slate-900">{profile.pending_change.headline}</dd></div>
                  <div className="rounded-lg bg-white p-2 sm:col-span-2"><dt className="text-[10px] font-bold text-slate-500">Bio usulan</dt><dd className="mt-1 whitespace-pre-line break-words text-slate-900">{profile.pending_change.bio}</dd></div>
                </dl>
              </div>}
              <div className="mt-3 rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Bio saat ini</p>
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">{profile.bio || 'Belum ada bio.'}</p>
              </div>
              {profileChangeHistory[profile.user_id]?.length ? <div className="mt-3 rounded-xl border border-violet-100 bg-violet-50/60 p-3"><p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-violet-900">Riwayat perubahan profil · sebelum / sesudah</p><ol className="space-y-3">{profileChangeHistory[profile.user_id].map((entry) => <li key={entry.id} className="border-b border-violet-100 pb-3 last:border-0 last:pb-0"><p className="text-[10px] font-semibold text-slate-600">{new Date(entry.changed_at).toLocaleString('id-ID')} · {entry.actor_id ? 'Akun pengguna' : 'Sistem / proses internal'}</p><div className="mt-2 space-y-2">{entry.changed_fields.map((field) => { const labels: Record<string,string> = { display_name: 'Nama tampilan', avatar_url: 'Foto profil', city: 'Kota', headline: 'Headline', bio: 'Bio' }; const formatValue = (value: unknown) => value === null || value === undefined || value === '' ? 'Kosong' : field === 'avatar_url' ? String(value) : String(value); return <div key={field} className="rounded-lg bg-white p-2"><p className="text-[10px] font-bold text-slate-700">{labels[field] || field}</p><p className="mt-1 break-words text-[10px] text-rose-700">Sebelum: {formatValue(entry.before_values[field])}</p><p className="mt-0.5 break-words text-[10px] text-emerald-700">Sesudah: {formatValue(entry.after_values[field])}</p></div>; })}</div></li>)}</ol></div> : <p className="mt-3 rounded-xl bg-slate-50 p-3 text-[10px] text-slate-500">Belum ada snapshot perubahan yang tercatat sejak fitur audit diaktifkan.</p>}
              <label className="mt-4 block text-[10px] font-bold text-slate-700">Catatan pemeriksaan internal (wajib, minimal 20 karakter)
                <textarea rows={3} value={profileReviewNotes[profile.user_id] || ''} onChange={(e) => setProfileReviewNotes((current) => ({ ...current, [profile.user_id]: e.target.value }))} maxLength={2000} placeholder="Catat hasil pemeriksaan nama tampilan, foto, kota, headline, dan bio..." className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/>
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                {profile.pending_change ? <>
                  <button disabled={!!actingProfileId || (profileReviewNotes[profile.user_id] || '').trim().length < 20} onClick={() => void reviewPendingProfileChange(profile.user_id,'approved')} className="rounded-lg bg-emerald-700 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-40"><CheckCircle2 className="mr-1 inline h-3 w-3"/> Setujui perubahan</button>
                  <button disabled={!!actingProfileId || (profileReviewNotes[profile.user_id] || '').trim().length < 20} onClick={() => void reviewPendingProfileChange(profile.user_id,'rejected')} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[10px] font-bold text-rose-800 disabled:opacity-40"><XCircle className="mr-1 inline h-3 w-3"/> Tolak usulan</button>
                </> : <>
                  <button disabled={!!actingProfileId || (profileReviewNotes[profile.user_id] || '').trim().length < 20} onClick={() => void reviewProfile(profile.user_id,'approved')} className="rounded-lg bg-emerald-700 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-40"><CheckCircle2 className="mr-1 inline h-3 w-3"/> Setujui profil</button>
                  <button disabled={!!actingProfileId || (profileReviewNotes[profile.user_id] || '').trim().length < 20} onClick={() => void reviewProfile(profile.user_id,'suspended')} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[10px] font-bold text-rose-800 disabled:opacity-40"><XCircle className="mr-1 inline h-3 w-3"/> Tangguhkan profil</button>
                </>}
              </div>
              {actingProfileId === profile.user_id && <p className="mt-2 flex items-center gap-2 text-[10px] text-slate-500"><Loader2 className="h-3 w-3 animate-spin"/> Menyimpan hasil pemeriksaan...</p>}
            </article>
          ))}</div>
        ) : (
        <>
        <div className="-mt-4 flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          {['pending','under_review','needs_revision','approved','rejected','all'].map((value) => <button key={value} onClick={() => { setFilter(value); setPage(0); }} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-bold ${filter === value ? 'bg-[#6819C8] text-white' : 'bg-slate-100 text-slate-600'}`}>{({pending:'Menunggu',under_review:'Diproses',needs_revision:'Perlu revisi',approved:'Disetujui',rejected:'Ditolak',all:'Semua'} as Record<string,string>)[value]}</button>)}
        </div>
        {loading ? <div className="py-12 text-center text-xs text-slate-500">Memuat pengajuan...</div> : rows.length === 0 ? <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-10 text-center"><FileText className="mx-auto h-8 w-8 text-slate-300"/><p className="mt-2 text-sm font-bold text-slate-800">Tidak ada pengajuan</p></div> : (
          <div className="mt-5 space-y-4">{rows.map((row) => (
            <article key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">{row.provider?.avatar_url ? <img src={row.provider.avatar_url} alt="" className="h-12 w-12 rounded-xl object-cover"/> : <div className="h-12 w-12 rounded-xl bg-violet-50"/>}<div><p className="text-sm font-extrabold text-slate-900">{row.provider?.display_name || 'Profil profesional tidak ditemukan'}</p><p className="mt-0.5 text-[10px] text-slate-500">{row.provider?.city || row.service_city} · {row.provider?.is_profile_complete ? 'Profil profesional lengkap' : 'Profil profesional belum lengkap'}</p></div></div>
                <span className="rounded-full bg-violet-50 px-3 py-1.5 text-[10px] font-bold text-violet-800">{({pending:'Menunggu',under_review:'Sedang diperiksa',needs_revision:'Perlu revisi',approved:'Disetujui',rejected:'Ditolak'} as Record<string,string>)[row.status] || row.status}</span>
              </div>
              <div className="mt-4"><p className="text-[10px] font-bold uppercase tracking-wide text-violet-700">{row.subcategory?.category?.title}</p><h2 className="mt-1 text-base font-extrabold text-slate-900">{row.subcategory?.title}</h2><p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-600">{row.service_description}</p></div>
              <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-slate-600"><span className="rounded-full bg-slate-100 px-2.5 py-1">{row.experience_years} tahun pengalaman</span><span className="rounded-full bg-slate-100 px-2.5 py-1">{row.service_city}</span><span className="rounded-full bg-slate-100 px-2.5 py-1">{row.delivery_modes.join(' / ')}</span><span className="rounded-full bg-slate-100 px-2.5 py-1">{formatProfessionalRate(row.rate_amount, row.pricing_unit)}</span></div>
              <div className="mt-3 rounded-xl bg-amber-50 p-3 text-[10px] leading-relaxed text-amber-950"><strong>Checklist verifikasi khusus {row.subcategory?.title}:</strong><ul className="mt-1 list-disc space-y-1 pl-4">{getProfessionalVerificationGuide(row.subcategory_id).reviewer.map((item, index) => <li key={index}>{item}</li>)}</ul><p className="mt-2 text-amber-800">Tier minimum: {row.subcategory?.verification_level}. Checklist ini panduan pemeriksaan; Admin tetap wajib memastikan aturan dan kewenangan yang berlaku.</p></div>
              <div className="mt-3 flex flex-wrap gap-2">{row.credential_url && <a href={row.credential_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-violet-700"><FileText className="h-3 w-3"/> Dokumen kompetensi <ExternalLink className="h-3 w-3"/></a>}{row.supporting_url && <a href={row.supporting_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-violet-700"><FileText className="h-3 w-3"/> Dokumen pendukung <ExternalLink className="h-3 w-3"/></a>}{(row.credential_url_error || row.supporting_url_error) && <span role="alert" className="text-[10px] font-semibold text-rose-700">Lampiran tercatat, tetapi tautan aman gagal dibuat. Muat ulang atau periksa akses Storage sebelum mengambil keputusan.</span>}{!row.credential_document_path && !row.supporting_document_path && <span className="text-[10px] text-slate-500">Tidak ada dokumen lampiran.</span>}</div>
              <label className="mt-4 block text-[10px] font-bold text-slate-700">Catatan verifikasi internal (wajib saat menyetujui)<textarea rows={3} value={verificationNotes[row.id] || ''} onChange={(e) => setVerificationNotes((current) => ({ ...current, [row.id]: e.target.value }))} maxLength={2000} placeholder="Catat apa yang diperiksa: identitas, penerbit dokumen, kecocokan nama, masa berlaku, ruang lingkup izin, atau referensi kerja. Minimal 20 karakter." className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/></label>
              <label className="mt-3 block text-[10px] font-bold text-slate-700">Catatan untuk pemohon<textarea rows={2} value={notes[row.id] || ''} onChange={(e) => setNotes((current) => ({ ...current, [row.id]: e.target.value }))} maxLength={1000} placeholder="Alasan revisi atau informasi yang perlu diketahui pemohon..." className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs font-normal"/></label>
              {row.admin_note && <p className="mt-2 text-[10px] text-slate-500">Catatan sebelumnya: {row.admin_note}</p>}{statusHistory[row.id]?.length > 0 && <div className="mt-4 rounded-xl bg-slate-50 p-3"><p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">Riwayat status</p><ol className="space-y-3">{statusHistory[row.id].map((entry, index) => <li key={entry.id} className="relative pl-4"><span className={`absolute left-0 top-1.5 h-2 w-2 rounded-full ${index === statusHistory[row.id].length - 1 ? 'bg-violet-600' : 'bg-slate-300'}`}/><p className="text-[10px] font-bold text-slate-800">{entry.from_status ? statusLabels[entry.from_status] + ' → ' : 'Pengajuan dibuat · '}{statusLabels[entry.to_status] || entry.to_status}</p><p className="mt-0.5 text-[10px] text-slate-500">{new Date(entry.created_at).toLocaleString('id-ID')} · {entry.actor_role === 'admin' ? 'Admin YUKU' : entry.actor_role === 'applicant' ? 'Pemohon' : 'Sistem'}</p>{entry.admin_note && <p className="mt-1 text-[10px] text-slate-600">Catatan: {entry.admin_note}</p>}</li>)}</ol></div>}
              {row.status !== 'approved' && row.status !== 'rejected' && <div className="mt-3 flex flex-wrap gap-2">
                <button disabled={!!actingId} onClick={() => void review(row.id,'under_review')} className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-700 disabled:opacity-50"><Clock3 className="mr-1 inline h-3 w-3"/> Tandai diproses</button>
                <button disabled={!!actingId} onClick={() => void review(row.id,'needs_revision')} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] font-bold text-amber-800 disabled:opacity-50">Minta revisi</button>
                <button disabled={!!actingId || !row.provider?.is_profile_complete || (verificationNotes[row.id] || '').trim().length < 20 || ((row.subcategory?.verification_level === 'license' || row.subcategory?.verification_level === 'credential') && (!row.credential_document_path || !row.credential_url || row.credential_url_error)) || (!!row.credential_document_path && (!row.credential_url || row.credential_url_error)) || (row.subcategory?.verification_level === 'reference' && (!row.supporting_document_path || !row.supporting_url || row.supporting_url_error)) || (!!row.supporting_document_path && (!row.supporting_url || row.supporting_url_error))} onClick={() => void review(row.id,'approved')} className="rounded-lg bg-emerald-700 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-40"><CheckCircle2 className="mr-1 inline h-3 w-3"/> Setujui & tampilkan</button>
                <button disabled={!!actingId} onClick={() => void review(row.id,'rejected')} className="rounded-lg bg-rose-700 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50"><XCircle className="mr-1 inline h-3 w-3"/> Tolak</button>
              </div>}
              {actingId === row.id && <p className="mt-2 flex items-center gap-2 text-[10px] text-slate-500"><Loader2 className="h-3 w-3 animate-spin"/> Menyimpan keputusan...</p>}
            </article>
          ))}</div>
        )}
        {!loading && totalRows > 0 && <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[10px] text-slate-500">Menampilkan {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalRows)} dari {totalRows} pengajuan</p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page === 0 || loading} onClick={() => setPage((current) => Math.max(0, current - 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-700 disabled:opacity-40">Sebelumnya</button>
            <span className="text-[10px] font-semibold text-slate-600">{page + 1}/{totalPages}</span>
            <button type="button" disabled={page + 1 >= totalPages || loading} onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-700 disabled:opacity-40">Berikutnya</button>
          </div>
        </div>}
        </>
        )}
      </div>
    </main>
  );
};

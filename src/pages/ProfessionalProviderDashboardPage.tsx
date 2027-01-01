import React, { useCallback, useEffect, useRef, useState } from 'react';
import '../styles/professional-dashboard-android.css';
import '../styles/professional-dashboard-mobile-web.css';
import { ArrowLeft, BriefcaseBusiness, CheckCircle2, Clock3, AlertCircle, FileText, Plus, RefreshCw, ShieldCheck, Power, Camera, Upload } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { getProfessionalPricingUnit } from '../lib/professionalServicePricing';
import { compressProfileImage } from '../utils/compressProfileImage';
import { ProfessionalProjectProviderOrders } from '../components/professional/ProfessionalProjectProviderOrders';
import { ProfessionalPayoutDestinationPanel } from '../components/professional/ProfessionalPayoutDestinationPanel';
import { ProfessionalProviderFinancePanel } from '../components/professional/ProfessionalProviderFinancePanel';

interface Props { onNavigate: (path: AppRoute) => void; }
interface ProviderProfile { user_id: string; display_name: string; city: string; headline: string; bio: string; avatar_url: string | null; is_profile_complete: boolean; review_status: string; }
interface Application { id: string; subcategory_id: string; status: string; admin_note: string | null; created_at: string; service_city: string; rate_amount: number; pricing_unit: string; }
interface Listing { id: string; subcategory_id: string; approval_status: string; is_active: boolean; service_city: string; rate_amount: number; pricing_unit: string; service_description: string; delivery_modes: string[]; }
interface ServiceLabel { id: string; title: string; }
interface QuoteRequest { id: string; service_id: string; customer_brief: string; status: string; offer_amount: number | null; offer_message: string | null; created_at: string; }
interface QuoteDraft { amount: string; message: string; }

const statusLabel: Record<string,string> = {
  pending: 'Menunggu pemeriksaan', under_review: 'Sedang diperiksa',
  approved: 'Disetujui', rejected: 'Ditolak', needs_revision: 'Perlu perbaikan',
  pending_review: 'Menunggu review ulang', suspended: 'Ditangguhkan',
};
const statusTone = (status: string) => status === 'approved' ? 'bg-emerald-50 text-emerald-700' : status === 'rejected' || status === 'suspended' ? 'bg-rose-50 text-rose-700' : status === 'needs_revision' ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-700';

export const ProfessionalProviderDashboardPage: React.FC<Props> = ({ onNavigate }) => {
  const { user, role, accessSnapshot, isAuthLoading } = useAuth();
  const professionalWorkspaceAvailable = accessSnapshot?.accountStatus === 'active' && accessSnapshot.capabilities.professionalProvider?.status === 'approved';
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [quoteRequests, setQuoteRequests] = useState<QuoteRequest[]>([]);
  const [quoteDrafts, setQuoteDrafts] = useState<Record<string, QuoteDraft>>({});
  const [quoteActionId, setQuoteActionId] = useState<string | null>(null);
  const [quoteActionError, setQuoteActionError] = useState('');
  const [labels, setLabels] = useState<Record<string,string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState('');
  const [profileDraft, setProfileDraft] = useState({ display_name: '', city: '', headline: '', bio: '' });
  const [hasPendingProfileChange, setHasPendingProfileChange] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaveMessage, setProfileSaveMessage] = useState('');
  const [profileSaveError, setProfileSaveError] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState('');
  const loadRequestId = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    if (!user) {
      setProfile(null); setApplications([]); setListings([]); setQuoteRequests([]);
      setLabels({}); setError(''); setLoading(false); return;
    }
    setLoading(true); setError('');
    try {
      const [profileResult, applicationResult, listingResult, categoryResult, quoteResult, pendingProfileResult] = await Promise.all([
        supabase.from('professional_provider_profiles')
          .select('user_id,display_name,city,headline,bio,avatar_url,is_profile_complete,review_status')
          .eq('user_id', user.id).maybeSingle(),
        supabase.from('professional_service_applications')
          .select('id,subcategory_id,status,admin_note,created_at,service_city,rate_amount,pricing_unit')
          .eq('applicant_id', user.id).order('created_at', { ascending: false }),
        supabase.from('professional_talent_services')
          .select('id,subcategory_id,approval_status,is_active,service_city,rate_amount,pricing_unit,service_description,delivery_modes')
          .eq('provider_id', user.id).order('created_at', { ascending: false }),
        supabase.from('professional_service_categories')
          .select('professional_service_subcategories(id,title)'),
        supabase.from('professional_service_quote_requests')
          .select('id,service_id,customer_brief,status,offer_amount,offer_message,created_at')
          .eq('provider_id', user.id).order('created_at', { ascending: false }),
        supabase.from('professional_provider_profile_pending_changes')
          .select('provider_id,display_name,city,headline,bio,updated_at')
          .eq('provider_id', user.id).maybeSingle(),
      ]);
      if (requestId !== loadRequestId.current) return;
      const quoteTableUnavailable = quoteResult.error?.code === '42P01' || quoteResult.error?.code === 'PGRST205';
      const failedSections = [
        profileResult.error && 'profil',
        applicationResult.error && 'riwayat pengajuan',
        listingResult.error && 'daftar layanan',
        categoryResult.error && 'kategori layanan',
        !quoteTableUnavailable && quoteResult.error && 'permintaan penawaran',
        pendingProfileResult.error && 'usulan perubahan profil',
      ].filter(Boolean);
      if (failedSections.length) {
        setProfile(null); setApplications([]); setListings([]); setQuoteRequests([]); setLabels({});
        setError(`Data dashboard belum dapat dimuat (${failedSections.join(', ')}). Periksa koneksi dan izin akun, lalu coba muat ulang.`);
        return;
      }
      setProfile(profileResult.data as ProviderProfile | null);
      const pendingProfile = pendingProfileResult.data;
      setHasPendingProfileChange(Boolean(pendingProfile));
      setProfileDraft({
        display_name: pendingProfile?.display_name || profileResult.data?.display_name || '',
        city: pendingProfile?.city || profileResult.data?.city || '',
        headline: pendingProfile?.headline || profileResult.data?.headline || '',
        bio: pendingProfile?.bio || profileResult.data?.bio || '',
      });
      setApplications((applicationResult.data || []) as Application[]);
      setListings((listingResult.data || []) as Listing[]);
      setQuoteRequests((quoteTableUnavailable ? [] : quoteResult.data || []) as QuoteRequest[]);
      const nextLabels: Record<string,string> = {};
      (categoryResult.data || []).forEach((category: any) => (category.professional_service_subcategories || []).forEach((item: ServiceLabel) => { nextLabels[item.id] = item.title; }));
      setLabels(nextLabels);
    } catch (loadError) {
      if (requestId !== loadRequestId.current) return;
      console.error('Failed to load professional provider dashboard:', loadError);
      setProfile(null); setApplications([]); setListings([]); setQuoteRequests([]); setLabels({});
      setError('Dashboard gagal dimuat karena gangguan koneksi atau sistem. Coba muat ulang.');
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user || professionalWorkspaceAvailable) void load();
    else setLoading(false);
  }, [isAuthLoading, user?.id, professionalWorkspaceAvailable, load, refreshKey]);

  useEffect(() => {
    if (!avatarFile) { setAvatarPreview(null); return; }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  const saveProfileChange = async () => {
    if (!user || !profile || profile.review_status !== 'approved' || savingProfile) return;
    if (profileDraft.display_name.trim().length < 2 || profileDraft.city.trim().length < 2
      || profileDraft.headline.trim().length < 3 || profileDraft.bio.trim().length < 20) {
      setProfileSaveError('Nama minimal 2 karakter, kota 2 karakter, judul 3 karakter, dan bio 20 karakter.');
      setProfileSaveMessage('');
      return;
    }
    setSavingProfile(true); setProfileSaveError(''); setProfileSaveMessage('');
    try {
      const { error: saveError } = await supabase.rpc('submit_professional_provider_profile_change', {
        p_display_name: profileDraft.display_name.trim(), p_city: profileDraft.city.trim(),
        p_headline: profileDraft.headline.trim(), p_bio: profileDraft.bio.trim(),
      });
      if (saveError) throw saveError;
      setHasPendingProfileChange(true);
      setProfileSaveMessage('Usulan perubahan terkirim. Profil publik tetap menggunakan data lama sampai Admin menyetujui perubahan.');
    } catch (saveError) {
      setProfileSaveError(saveError instanceof Error ? saveError.message : 'Usulan perubahan belum berhasil dikirim. Coba lagi.');
    } finally { setSavingProfile(false); }
  };

  const saveAvatar = async () => {
    if (!user || !profile || !avatarFile || avatarSaving) return;
    setAvatarSaving(true);
    setAvatarMessage('');
    let uploadedPath: string | null = null;
    try {
      const compressed = await compressProfileImage(avatarFile);
      uploadedPath = `${user.id}/professional-avatar-${Date.now()}.webp`;
      const { error: uploadError } = await supabase.storage.from('avatars').upload(uploadedPath, compressed, { contentType: 'image/webp', cacheControl: '3600', upsert: false });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('avatars').getPublicUrl(uploadedPath);
      const { error: updateError } = await supabase.from('professional_provider_profiles').update({ avatar_url: publicData.publicUrl }).eq('user_id', user.id);
      if (updateError) throw updateError;
      setProfile((current) => current ? { ...current, avatar_url: publicData.publicUrl } : current);
      setAvatarFile(null);
      setAvatarMessage('Foto profil berhasil diperbarui dan akan tampil di kartu Profesional Pilihan.');
    } catch (err) {
      if (uploadedPath) await supabase.storage.from('avatars').remove([uploadedPath]);
      setAvatarMessage(err instanceof Error ? err.message : 'Foto belum berhasil disimpan. Coba lagi.');
    } finally { setAvatarSaving(false); }
  };

  const toggleListing = async (item: Listing) => {
    if (item.approval_status !== 'approved' || togglingId) return;
    setTogglingId(item.id); setToggleError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('set_my_professional_service_active', {
        p_service_id: item.id, p_is_active: !item.is_active,
      });
      if (rpcError || !data?.success) {
        setToggleError(rpcError?.message || 'Status layanan belum berhasil diubah. Muat ulang dan coba lagi.');
      } else {
        setListings((current) => current.map((listing) => listing.id === item.id
          ? { ...listing, is_active: Boolean(data.is_active) } : listing));
      }
    } catch (toggleError) {
      console.error('Failed to update professional service visibility:', toggleError);
      setToggleError('Status layanan belum berhasil diubah karena gangguan koneksi. Perbarui data sebelum mencoba lagi.');
    } finally { setTogglingId(null); }
  };

  const submitQuoteOffer = async (quote: QuoteRequest) => {
    const draft = quoteDrafts[quote.id];
    const amount = Number(draft?.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || (draft?.message || '').trim().length < 10 || quoteActionId) return;
    setQuoteActionId(quote.id); setQuoteActionError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('submit_professional_quote_offer', {
        p_quote_request_id: quote.id, p_offer_amount: amount,
        p_offer_message: draft.message.trim(), p_expires_at: null,
      });
      if (rpcError) throw new Error(rpcError.message || 'Penawaran belum berhasil dikirim.');
      if (data?.success !== true || data.status !== 'offered') {
        throw new Error(data?.message || 'Server belum mengonfirmasi penawaran. Muat ulang dan periksa status permintaan.');
      }
      setQuoteDrafts((current) => { const next = { ...current }; delete next[quote.id]; return next; });
      setRefreshKey((n) => n + 1);
    } catch (actionError: any) {
      setQuoteActionError(actionError?.message || 'Penawaran belum berhasil dikirim.');
    } finally {
      setQuoteActionId(null);
    }
  };

  const declineQuoteRequest = async (quote: QuoteRequest) => {
    if (quoteActionId) return;
    setQuoteActionId(quote.id); setQuoteActionError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('decline_professional_quote_request', {
        p_quote_request_id: quote.id, p_reason: null,
      });
      if (rpcError) throw new Error(rpcError.message || 'Permintaan belum berhasil ditolak.');
      if (data?.success !== true || data.status !== 'declined') {
        throw new Error(data?.message || 'Server belum mengonfirmasi penolakan. Muat ulang dan periksa status permintaan.');
      }
      setRefreshKey((n) => n + 1);
    } catch (actionError: any) {
      setQuoteActionError(actionError?.message || 'Permintaan belum berhasil ditolak.');
    } finally {
      setQuoteActionId(null);
    }
  };

  const approved = listings.filter((item) => item.approval_status === 'approved');
  const active = approved.filter((item) => item.is_active);
  const pending = applications.filter((item) => ['pending','under_review','needs_revision'].includes(item.status)).length;

  if (isAuthLoading || loading) return <main className="min-h-[65vh] bg-[#F7F7F8] px-4 py-8"><p className="mx-auto max-w-xl text-sm text-slate-500">Memuat dashboard jasa profesional...</p></main>;
  if (!user) return <main className="min-h-[65vh] bg-[#F7F7F8] px-4 py-8"><section className="mx-auto max-w-xl rounded-2xl bg-white p-5"><h1 className="text-lg font-extrabold text-slate-900">Dashboard Jasa Profesional</h1><p className="mt-2 text-sm text-slate-600">Masuk ke akun YUKU untuk melihat pengajuan dan layanan profesional.</p><button onClick={() => onNavigate('/login')} className="mt-4 rounded-xl bg-[#6819C8] px-4 py-3 text-sm font-bold text-white">Masuk</button></section></main>;
  if (!accessSnapshot) return <main className="min-h-[65vh] bg-[#F7F7F8] px-4 py-8"><section className="mx-auto max-w-xl rounded-2xl bg-white p-5"><h1 className="text-lg font-extrabold text-slate-900">Akses belum dapat diverifikasi</h1><p className="mt-2 text-sm text-slate-600">YUKU belum dapat memeriksa hak akses penyedia profesional. Muat ulang atau kembali ke beranda.</p><button onClick={() => onNavigate('/')} className="mt-4 rounded-xl bg-[#6819C8] px-4 py-3 text-sm font-bold text-white">Kembali ke Beranda</button></section></main>;
  if (accessSnapshot.accountStatus !== 'active') {
    const needsVerification = accessSnapshot.accountStatus === 'pending_verification';
    return <main className="min-h-[65vh] bg-[#F7F7F8] px-4 py-8"><section className="mx-auto max-w-xl rounded-2xl bg-white p-5"><h1 className="text-lg font-extrabold text-slate-900">{needsVerification ? 'Verifikasi akun diperlukan' : 'Akses akun dibatasi'}</h1><p className="mt-2 text-sm text-slate-600">{needsVerification ? 'Selesaikan verifikasi identitas dan persyaratan akun sebelum mengelola layanan profesional.' : 'Akun YUKU belum dapat menggunakan ruang kerja profesional. Hubungi Pusat Bantuan untuk informasi lebih lanjut.'}</p><button onClick={() => onNavigate(needsVerification ? '/verifikasi-ktp' : '/bantuan')} className="mt-4 rounded-xl bg-[#6819C8] px-4 py-3 text-sm font-bold text-white">{needsVerification ? 'Selesaikan Verifikasi' : 'Buka Pusat Bantuan'}</button></section></main>;
  }
  if (!professionalWorkspaceAvailable) return <main className="min-h-[65vh] bg-[#F7F7F8] px-4 py-8"><section className="mx-auto max-w-xl rounded-2xl bg-white p-5"><h1 className="text-lg font-extrabold text-slate-900">Dashboard Jasa Profesional belum tersedia</h1><p className="mt-2 text-sm text-slate-600">Dashboard hanya dapat digunakan penyedia yang sudah disetujui. Silakan lanjutkan atau periksa status pengajuan Anda.</p><button onClick={() => onNavigate(role === 'admin' ? '/admin' : '/daftar-jasa-profesional')} className="mt-4 rounded-xl bg-[#6819C8] px-4 py-3 text-sm font-bold text-white">{role === 'admin' ? 'Buka Admin' : 'Buka Pengajuan Jasa Profesional'}</button></section></main>;

  return <main className="yuku-professional-dashboard min-h-[70vh] bg-white px-3 py-5 sm:px-5 sm:py-8">
    <div className="mx-auto max-w-3xl space-y-4">
      <button onClick={() => onNavigate('/jasa-profesional')} className="flex items-center gap-2 text-xs font-bold text-violet-800"><ArrowLeft className="h-4 w-4"/> Jelajah Jasa Profesional</button>
      <header className="rounded-2xl bg-[#6819C8] p-5 text-white shadow-sm">
        <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-violet-200">Ruang penyedia</p><h1 className="mt-1 text-xl font-extrabold">Dashboard Jasa Profesional</h1><p className="mt-1 text-xs text-violet-100">Kelola informasi dan pantau proses layananmu.</p></div><BriefcaseBusiness className="h-8 w-8 shrink-0 text-violet-200"/></div>
        <p className="mt-4 text-base font-bold">{profile?.display_name || user.user_metadata?.full_name || 'Penyedia Jasa Profesional'}</p>
        <p className="mt-1 text-xs text-violet-100">{profile?.headline || 'Lengkapi profil profesionalmu'}{profile?.city ? ' · '+profile.city : ''}</p>
      </header>

      {error && <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><AlertCircle className="h-4 w-4 shrink-0"/><span>{error}</span><button onClick={() => setRefreshKey((n) => n+1)} className="ml-auto shrink-0 font-bold underline">Muat ulang</button></div>}

      <section aria-label="Ringkasan usaha profesional" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-[10px] font-semibold text-slate-500">Total pengajuan</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{applications.length}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-[10px] font-semibold text-slate-500">Perlu perhatian</p><p className="mt-1 text-2xl font-extrabold text-amber-600">{pending}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-[10px] font-semibold text-slate-500">Layanan disetujui</p><p className="mt-1 text-2xl font-extrabold text-emerald-700">{approved.length}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-[10px] font-semibold text-slate-500">Aktif di katalog</p><p className="mt-1 text-2xl font-extrabold text-violet-700">{active.length}</p></div>
      </section>

      <nav aria-label="Navigasi dashboard profesional" className="yuku-professional-dashboard-nav flex flex-col gap-0 rounded-2xl border border-purple-100 bg-white px-3">
        {[
          {label:'Pesanan',target:'project-orders'},
          {label:'Saldo & pencairan',target:'provider-payout'},
          {label:'Layanan',target:'my-listings'},
          {label:'Profil & rekening',target:'profile-management'},
          {label:'Riwayat & penawaran',target:'service-history'},
        ].map((item) => <button key={item.target} type="button" onClick={() => document.getElementById(item.target)?.scrollIntoView({behavior:'smooth',block:'start'})} className="flex min-h-[52px] w-full items-center justify-between border-b border-slate-100 px-1 py-3 text-left text-xs font-bold text-[#5B13A6] transition-colors hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">{item.label}</button>)}
      </nav>

      <div id="project-orders" className="scroll-mt-24"><ProfessionalProjectProviderOrders /></div>

      <details id="profile-management" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white">
        <summary className="cursor-pointer list-none px-4 py-4 text-sm font-extrabold text-slate-900 marker:hidden">Profil & rekening pencairan <span className="ml-1 text-[10px] font-medium text-slate-500">Kelola foto, data profil, dan rekening</span></summary>
        <div className="space-y-3 border-t border-slate-100 p-3">
      <section id="profile-photo" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-extrabold text-slate-900">Foto profil profesional</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">Foto ini tampil di kartu penyedia pada halaman Profesional Pilihan. Gunakan foto diri yang jelas, bukan foto KTP.</p>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-[76px] w-[76px] shrink-0 overflow-hidden rounded-2xl bg-violet-50 ring-1 ring-violet-100">
            {(avatarPreview || profile?.avatar_url) ? <img src={avatarPreview || profile?.avatar_url || ''} alt="Pratinjau foto profil profesional" className="h-full w-full object-cover" /> : <div className="flex h-full w-full flex-col items-center justify-center text-violet-500"><Camera className="h-6 w-6"/><span className="mt-1 text-[9px] font-semibold">Belum ada foto</span></div>}
          </div>
          <div className="min-w-0 flex-1">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-violet-200 px-3 py-2.5 text-xs font-bold text-violet-800">
              <Upload className="h-4 w-4"/> {avatarFile ? 'Ganti pilihan foto' : profile?.avatar_url ? 'Ganti foto' : 'Pilih foto'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => { const file = event.target.files?.[0] || null; setAvatarMessage(''); setAvatarFile(file); event.currentTarget.value = ''; }} />
            </label>
            <p className="mt-1.5 text-[10px] text-slate-500">JPG, PNG, WebP · maksimal 10 MB</p>
          </div>
        </div>
        {avatarMessage && <p role="status" className="mt-3 rounded-lg bg-slate-50 p-2.5 text-[10px] text-slate-700">{avatarMessage}</p>}
        {avatarFile && <button type="button" disabled={avatarSaving || !profile} onClick={() => void saveAvatar()} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-4 py-3 text-xs font-bold text-white disabled:opacity-50">{avatarSaving ? 'Menyimpan foto...' : 'Simpan foto profil'}</button>}
        {!profile && <p className="mt-2 text-[10px] text-amber-700">Profil penyedia belum tersedia. Lengkapi pengajuan terlebih dahulu.</p>}
      </section>

      <section id="profile-status" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-extrabold text-slate-900">Status profil profesional</h2><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusTone(profile?.review_status || 'pending')}`}>{statusLabel[profile?.review_status || ''] || (profile ? profile.review_status : 'Belum dibuat')}</span></div>
        <div className="mt-3 flex items-start gap-2 text-xs text-slate-600"><ShieldCheck className="h-4 w-4 shrink-0 text-violet-700"/><span>{profile?.is_profile_complete ? 'Data profil utama sudah lengkap.' : 'Profil belum lengkap. Lengkapi data melalui halaman pengajuan.'} Foto profil diperbarui langsung setelah disimpan. Perubahan nama, kota, judul keahlian, dan bio dikirim sebagai usulan serta baru tampil di profil publik setelah disetujui Admin.</span></div>
        <button onClick={() => onNavigate('/daftar-jasa-profesional')} className="mt-3 rounded-xl border border-violet-200 px-3 py-2.5 text-xs font-bold text-violet-800">Lihat / lengkapi profil dan pengajuan</button>
      </section>

      {profile?.review_status === 'approved' && <section id="provider-payout" className="scroll-mt-24 space-y-3"><ProfessionalProviderFinancePanel /><div id="provider-payout-destination" className="scroll-mt-24"><ProfessionalPayoutDestinationPanel mode="provider" /></div></section>}

      {profile?.review_status === 'approved' && <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-extrabold text-slate-900">Edit profil profesional</h2><p className="mt-1 text-[11px] leading-relaxed text-slate-500">Perubahan akan diperiksa Admin. Profil publik tetap memakai data lama sampai disetujui.</p></div><span className="shrink-0 rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-700">Review Admin</span></div>
        {hasPendingProfileChange && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">Ada perubahan profil yang menunggu pemeriksaan. Kamu dapat memperbarui usulan sebelum diperiksa.</p>}
        <div className="mt-3 space-y-3">
          <label className="block text-xs font-semibold text-slate-700">Nama tampilan<input value={profileDraft.display_name} onChange={(e) => setProfileDraft((v) => ({ ...v, display_name: e.target.value }))} maxLength={100} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" /></label>
          <label className="block text-xs font-semibold text-slate-700">Kota domisili<input value={profileDraft.city} onChange={(e) => setProfileDraft((v) => ({ ...v, city: e.target.value }))} maxLength={100} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" /></label>
          <label className="block text-xs font-semibold text-slate-700">Judul keahlian<input value={profileDraft.headline} onChange={(e) => setProfileDraft((v) => ({ ...v, headline: e.target.value }))} maxLength={200} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" /></label>
          <label className="block text-xs font-semibold text-slate-700">Tentang penyedia<textarea value={profileDraft.bio} onChange={(e) => setProfileDraft((v) => ({ ...v, bio: e.target.value }))} rows={4} maxLength={2000} className="mt-1.5 w-full rounded-xl border border-slate-200 p-3 text-xs" /></label>
        </div>
        {profileSaveError && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[11px] text-rose-800">{profileSaveError}</p>}
        {profileSaveMessage && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-[11px] text-emerald-800">{profileSaveMessage}</p>}
        <button type="button" onClick={() => void saveProfileChange()} disabled={savingProfile} className="mt-3 w-full rounded-xl bg-[#6819C8] px-4 py-3 text-xs font-bold text-white disabled:opacity-50">{savingProfile ? 'Mengirim usulan...' : hasPendingProfileChange ? 'Perbarui usulan perubahan' : 'Kirim perubahan untuk diperiksa'}</button>
      </section>}
        </div>
      </details>

      <section id="my-listings" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold text-slate-900">Layanan saya</h2><span className="text-[10px] text-slate-500">{listings.length} layanan</span></div>
        {listings.length === 0 ? <div className="mt-3 rounded-xl bg-slate-50 p-4 text-center"><BriefcaseBusiness className="mx-auto h-6 w-6 text-slate-400"/><p className="mt-2 text-xs text-slate-600">Belum ada layanan yang diterbitkan.</p><button onClick={() => onNavigate('/daftar-jasa-profesional')} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white"><Plus className="h-4 w-4"/> Ajukan layanan</button></div>
          : <div className="mt-3 space-y-3">{listings.map((item) => <article key={item.id} className="rounded-xl border border-slate-100 p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="text-xs font-extrabold text-slate-900">{labels[item.subcategory_id] || 'Layanan profesional'}</h3><p className="mt-1 text-[10px] text-slate-500">{item.service_city} · {(item.delivery_modes || []).map((mode) => mode === 'online' ? 'Online' : 'Offline').join(' / ')}</p></div><span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${statusTone(item.approval_status)}`}>{statusLabel[item.approval_status] || item.approval_status}</span></div><p className="mt-2 text-xs font-bold text-violet-800">Rp {Number(item.rate_amount || 0).toLocaleString('id-ID')} · {getProfessionalPricingUnit(item.pricing_unit)?.label || 'tarif'}</p><p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-slate-600">{item.service_description}</p><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] text-slate-500">{item.is_active ? 'Ditampilkan aktif di katalog' : 'Tidak aktif di katalog'}</p>{item.approval_status === 'approved' && <button type="button" disabled={togglingId !== null} onClick={() => void toggleListing(item)} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[10px] font-bold disabled:opacity-50 ${item.is_active ? 'border border-rose-200 text-rose-700' : 'bg-violet-700 text-white'}`}><Power className="h-3.5 w-3.5"/>{togglingId === item.id ? 'Menyimpan...' : item.is_active ? 'Nonaktifkan' : 'Aktifkan layanan'}</button>}</div></article>)}</div>}
        {toggleError && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-[10px] text-rose-800">{toggleError}</p>}<p className="mt-3 rounded-lg bg-slate-50 p-3 text-[10px] leading-relaxed text-slate-600">Hanya layanan yang sudah disetujui Admin yang dapat diaktifkan atau dinonaktifkan. Mengubah status tidak mengubah persetujuan, harga, atau detail layanan.</p>
      </section>


      <details id="service-history" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white">
        <summary className="cursor-pointer list-none px-4 py-4 text-sm font-extrabold text-slate-900">Riwayat & penawaran <span className="ml-1 text-[10px] font-medium text-slate-500">{quoteRequests.filter((q) => q.status === 'requested').length} penawaran menunggu · {applications.length} pengajuan</span></summary>
        <div className="space-y-3 border-t border-slate-100 p-3">
      <section id="quote-requests" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-extrabold text-slate-900">Permintaan penawaran masuk</h2><span className="text-[10px] text-slate-500">{quoteRequests.filter((q) => q.status === 'requested').length} menunggu</span></div>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">Khusus layanan proyek dengan harga yang disepakati setelah kebutuhan diperiksa.</p>
        {quoteActionError && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-2 text-[10px] text-rose-700">{quoteActionError}</p>}
        {quoteRequests.length === 0 ? <p className="mt-3 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">Belum ada permintaan penawaran.</p> : <div className="mt-3 space-y-3">{quoteRequests.map((quote) => {
          const draft = quoteDrafts[quote.id] || { amount: '', message: '' };
          return <article key={quote.id} className="rounded-xl border border-slate-100 p-3">
            <div className="flex items-center justify-between gap-2"><p className="text-xs font-extrabold text-slate-900">{labels[listings.find((item) => item.id === quote.service_id)?.subcategory_id || ''] || 'Permintaan jasa proyek'}</p><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${quote.status === 'requested' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{quote.status === 'requested' ? 'Perlu ditinjau' : quote.status === 'offered' ? 'Penawaran terkirim' : quote.status === 'accepted' ? 'Disetujui customer' : quote.status === 'declined' ? 'Ditolak' : quote.status === 'withdrawn' ? 'Dibatalkan customer' : quote.status}</span></div>
            <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">{quote.customer_brief}</p>
            <p className="mt-2 text-[10px] text-slate-400">{new Date(quote.created_at).toLocaleString('id-ID')}</p>
            {quote.status === 'requested' && <div className="mt-3 space-y-2">
              <label className="block text-[10px] font-bold text-slate-700">Harga penawaran (Rp)<input inputMode="numeric" value={draft.amount} onChange={(event) => setQuoteDrafts((current) => ({ ...current, [quote.id]: { ...draft, amount: event.target.value.replace(/[^0-9]/g, '') } }))} placeholder="Contoh: 2500000" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-violet-500" /></label>
              <label className="block text-[10px] font-bold text-slate-700">Rincian penawaran<textarea value={draft.message} onChange={(event) => setQuoteDrafts((current) => ({ ...current, [quote.id]: { ...draft, message: event.target.value } }))} rows={3} maxLength={2000} placeholder="Jelaskan ruang lingkup, hasil, revisi, dan estimasi waktu..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-violet-500" /></label>
              <div className="flex flex-wrap gap-2"><button type="button" disabled={quoteActionId !== null || !Number.isSafeInteger(Number(draft.amount)) || Number(draft.amount) <= 0 || draft.message.trim().length < 10} onClick={() => void submitQuoteOffer(quote)} className="rounded-lg bg-[#6819C8] px-3 py-2 text-[10px] font-bold text-white disabled:opacity-40">{quoteActionId === quote.id ? 'Memproses...' : 'Kirim Penawaran'}</button><button type="button" disabled={quoteActionId !== null} onClick={() => void declineQuoteRequest(quote)} className="rounded-lg border border-rose-200 px-3 py-2 text-[10px] font-bold text-rose-700 disabled:opacity-40">Tolak permintaan</button></div>
            </div>}
            {quote.offer_amount !== null && <div className="mt-2 rounded-lg bg-violet-50 p-2 text-xs"><p className="font-bold text-violet-900">Rp {Number(quote.offer_amount).toLocaleString('id-ID')}</p><p className="mt-1 text-violet-800">{quote.offer_message}</p></div>}
          </article>;
        })}</div>}
      </section>

      <section id="application-history" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-extrabold text-slate-900">Riwayat pengajuan</h2>
        {applications.length === 0 ? <p className="mt-3 text-xs text-slate-500">Belum ada pengajuan. Mulai dengan mengajukan layanan profesional.</p> : <div className="mt-3 space-y-2">{applications.map((item) => <article key={item.id} className="rounded-xl border border-slate-100 p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-800">{labels[item.subcategory_id] || 'Jasa profesional'}</p><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${statusTone(item.status)}`}>{statusLabel[item.status] || item.status}</span></div><p className="mt-1 text-[10px] text-slate-500">{new Date(item.created_at).toLocaleString('id-ID')} · {item.service_city}</p>{item.admin_note && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[10px] text-amber-900">Catatan Admin: {item.admin_note}</p>}{item.status === 'needs_revision' && <button onClick={() => onNavigate('/daftar-jasa-profesional')} className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-[10px] font-bold text-amber-900">Perbaiki pengajuan</button>}</article>)}</div>}
      </section>
        </div>
      </details>

      <div className="flex flex-wrap gap-2"><button onClick={() => setRefreshKey((n) => n+1)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"><RefreshCw className="h-4 w-4"/> Perbarui data</button><button onClick={() => onNavigate('/jasa-profesional')} className="rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white">Lihat katalog jasa</button></div>
    </div>
  </main>;
};

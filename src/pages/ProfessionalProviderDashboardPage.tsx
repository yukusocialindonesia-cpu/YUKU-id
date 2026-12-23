import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, BriefcaseBusiness, CheckCircle2, Clock3, AlertCircle, FileText, Plus, RefreshCw, ShieldCheck, Power, Camera, Upload, Wallet, Banknote } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { getProfessionalPricingUnit } from '../lib/professionalServicePricing';
import { compressProfileImage } from '../utils/compressProfileImage';

interface Props { onNavigate: (path: AppRoute) => void; }
interface ProviderProfile { user_id: string; display_name: string; city: string; headline: string; bio: string; avatar_url: string | null; is_profile_complete: boolean; review_status: string; }
interface Application { id: string; subcategory_id: string; status: string; admin_note: string | null; created_at: string; service_city: string; rate_amount: number; pricing_unit: string; }
interface Listing { id: string; subcategory_id: string; approval_status: string; is_active: boolean; service_city: string; rate_amount: number; pricing_unit: string; service_description: string; delivery_modes: string[]; }
interface ServiceLabel { id: string; title: string; }
interface ProfessionalEarning { id: string; gross_amount: number; platform_fee_amount: number; provider_share_amount: number; held_amount: number; available_amount: number; allocated_amount: number; paid_amount: number; status: string; created_at: string; }
interface ProfessionalPayout { id: string; payout_number: string; amount: number; payout_status: string; bank_name: string; created_at: string; payout_reference: string | null; admin_note: string | null; }
interface ApplicationHistory { id: string; application_id: string; from_status: string | null; to_status: string; admin_note: string | null; actor_role: 'applicant' | 'admin' | 'system'; created_at: string; }

const statusLabel: Record<string,string> = {
  pending: 'Menunggu pemeriksaan', under_review: 'Sedang diperiksa',
  approved: 'Disetujui', rejected: 'Ditolak', needs_revision: 'Perlu perbaikan',
  pending_review: 'Menunggu review ulang', suspended: 'Ditangguhkan',
};
const statusTone = (status: string) => status === 'approved' ? 'bg-emerald-50 text-emerald-700' : status === 'rejected' || status === 'suspended' ? 'bg-rose-50 text-rose-700' : status === 'needs_revision' ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-700';

export const ProfessionalProviderDashboardPage: React.FC<Props> = ({ onNavigate }) => {
  const { user, isAuthLoading } = useAuth();
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [applicationHistory, setApplicationHistory] = useState<Record<string, ApplicationHistory[]>>({});
  const [listings, setListings] = useState<Listing[]>([]);
  const [labels, setLabels] = useState<Record<string,string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState('');
  const [pendingProfile, setPendingProfile] = useState<{display_name:string;city:string;headline:string;bio:string;updated_at:string} | null>(null);
  const [profileDraft, setProfileDraft] = useState({display_name:'',city:'',headline:'',bio:''});
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [earnings, setEarnings] = useState<ProfessionalEarning[]>([]);
  const [payouts, setPayouts] = useState<ProfessionalPayout[]>([]);
  const [financeError, setFinanceError] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutMessage, setPayoutMessage] = useState('');

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true); setError('');
    const [profileResult, applicationResult, listingResult, categoryResult, pendingProfileResult, earningsResult, payoutsResult] = await Promise.all([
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
      supabase.from('professional_provider_profile_pending_changes')
        .select('display_name,city,headline,bio,updated_at').eq('provider_id', user.id).maybeSingle(),
      supabase.from('professional_provider_earnings')
        .select('id,gross_amount,platform_fee_amount,provider_share_amount,held_amount,available_amount,allocated_amount,paid_amount,status,created_at')
        .eq('provider_id', user.id).order('created_at', { ascending: false }).limit(100),
      supabase.from('professional_provider_payout_requests')
        .select('id,payout_number,amount,payout_status,bank_name,created_at,payout_reference,admin_note')
        .eq('provider_id', user.id).order('created_at', { ascending: false }).limit(50),
    ]);
    const applicationIds = (applicationResult.data || []).map((item: any) => item.id);
    const { data: historyData, error: historyError } = applicationIds.length
      ? await supabase.from('professional_service_application_status_history')
          .select('id,application_id,from_status,to_status,admin_note,actor_role,created_at')
          .in('application_id', applicationIds)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
      : { data: [] as any[], error: null };
    const failed = [profileResult.error, applicationResult.error, listingResult.error, categoryResult.error, pendingProfileResult.error, historyError].filter(Boolean);
    setFinanceError(earningsResult.error || payoutsResult.error ? 'Data pendapatan/pencairan belum tersedia. Pastikan migrasi ledger Jasa Profesional sudah diterapkan.' : '');
    setEarnings((earningsResult.data || []) as ProfessionalEarning[]);
    setPayouts((payoutsResult.data || []) as ProfessionalPayout[]);
    if (failed.length) setError('Sebagian data dashboard belum berhasil dimuat. Tekan Muat ulang untuk mencoba lagi.');
    setApplicationHistory((historyData || []).reduce((acc: Record<string, ApplicationHistory[]>, entry: ApplicationHistory) => {
      (acc[entry.application_id] ||= []).push(entry);
      return acc;
    }, {}));
    setProfile(profileResult.data as ProviderProfile | null);
    const pendingData = pendingProfileResult.error ? null : pendingProfileResult.data;
    setPendingProfile(pendingData as typeof pendingProfile);
    const currentProfile = profileResult.data as ProviderProfile | null;
    setProfileDraft(pendingData
      ? { display_name: pendingData.display_name, city: pendingData.city, headline: pendingData.headline, bio: pendingData.bio }
      : { display_name: currentProfile?.display_name || '', city: currentProfile?.city || '', headline: currentProfile?.headline || '', bio: currentProfile?.bio || '' });
    setApplications((applicationResult.data || []) as Application[]);
    setListings((listingResult.data || []) as Listing[]);
    const nextLabels: Record<string,string> = {};
    (categoryResult.data || []).forEach((category: any) => (category.professional_service_subcategories || []).forEach((item: ServiceLabel) => { nextLabels[item.id] = item.title; }));
    setLabels(nextLabels);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { if (!isAuthLoading) void load(); }, [isAuthLoading, load, refreshKey]);

  useEffect(() => {
    if (!avatarFile) { setAvatarPreview(null); return; }
    const url = URL.createObjectURL(avatarFile);
    setAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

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

  const saveProfileChanges = async () => {
    if (!profile || profileSaving) return;
    setProfileSaving(true);
    setProfileMessage('');
    const { data, error: rpcError } = await supabase.rpc('submit_professional_provider_profile_change', {
      p_display_name: profileDraft.display_name.trim(),
      p_city: profileDraft.city.trim(),
      p_headline: profileDraft.headline.trim(),
      p_bio: profileDraft.bio.trim(),
    });
    if (rpcError || !data?.success) {
      setProfileMessage(rpcError?.message || 'Usulan perubahan belum berhasil dikirim.');
    } else {
      setProfileMessage('Usulan perubahan profil terkirim dan menunggu pemeriksaan Admin. Profil publik tetap menggunakan data yang sudah disetujui.');
      setRefreshKey((n) => n + 1);
    }
    setProfileSaving(false);
  };

  const toggleListing = async (item: Listing) => {
    if (item.approval_status !== 'approved' || togglingId) return;
    setTogglingId(item.id);
    setToggleError('');
    const { data, error: rpcError } = await supabase.rpc('set_my_professional_service_active', {
      p_service_id: item.id,
      p_is_active: !item.is_active,
    });
    if (rpcError || !data?.success) {
      setToggleError(rpcError?.message || 'Status layanan belum berhasil diubah. Muat ulang dan coba lagi.');
    } else {
      setListings((current) => current.map((listing) => listing.id === item.id
        ? { ...listing, is_active: Boolean(data.is_active) }
        : listing));
    }
    setTogglingId(null);
  };

  const approved = listings.filter((item) => item.approval_status === 'approved');
  const active = approved.filter((item) => item.is_active);
  const pending = applications.filter((item) => ['pending','under_review','needs_revision'].includes(item.status)).length;
  const heldEarnings = earnings.reduce((sum, item) => sum + Number(item.held_amount || 0), 0);
  const availableEarnings = earnings.reduce((sum, item) => sum + Number(item.available_amount || 0), 0);
  const allocatedEarnings = earnings.reduce((sum, item) => sum + Number(item.allocated_amount || 0), 0);
  const paidEarnings = earnings.reduce((sum, item) => sum + Number(item.paid_amount || 0), 0);
  const formatRupiah = (value: number) => `Rp ${Math.max(0, Math.trunc(value)).toLocaleString('id-ID')}`;
  const submitPayoutRequest = async () => {
    if (!user || payoutSubmitting) return;
    const amount = Number(payoutAmount.replace(/[^0-9]/g, ''));
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > availableEarnings) { setPayoutMessage('Nominal harus berupa rupiah bulat dan tidak melebihi saldo tersedia.'); return; }
    setPayoutSubmitting(true); setPayoutMessage('');
    const { data, error: requestError } = await supabase.rpc('request_professional_provider_payout', {
      p_amount: amount,
      p_bank_name: bankName.trim(),
      p_bank_account_number: bankAccountNumber.trim(),
      p_bank_account_holder_name: bankAccountHolder.trim(),
      p_idempotency_key: crypto.randomUUID(),
    });
    if (requestError || !data) {
      setPayoutMessage(requestError?.message || 'Permintaan pencairan belum berhasil dikirim.');
    } else {
      setPayoutMessage('Permintaan pencairan berhasil diajukan. Admin Finance akan memprosesnya; transfer bank belum otomatis dilakukan.');
      setPayoutAmount(''); setBankName(''); setBankAccountNumber(''); setBankAccountHolder('');
      setRefreshKey((n) => n + 1);
    }
    setPayoutSubmitting(false);
  };

  if (isAuthLoading || loading) return <main className="min-h-[65vh] bg-[#F7F7F8] px-4 py-8"><p className="mx-auto max-w-xl text-sm text-slate-500">Memuat dashboard jasa profesional...</p></main>;
  if (!user) return <main className="min-h-[65vh] bg-[#F7F7F8] px-4 py-8"><section className="mx-auto max-w-xl rounded-2xl bg-white p-5"><h1 className="text-lg font-extrabold text-slate-900">Dashboard Jasa Profesional</h1><p className="mt-2 text-sm text-slate-600">Masuk ke akun YUKU untuk melihat pengajuan dan layanan profesional.</p><button onClick={() => onNavigate('/login')} className="mt-4 rounded-xl bg-[#6819C8] px-4 py-3 text-sm font-bold text-white">Masuk</button></section></main>;

  return <main className="min-h-[70vh] bg-[#F7F7F8] px-3 py-5 sm:px-5 sm:py-8">
    <div className="mx-auto max-w-3xl space-y-4">
      <button onClick={() => onNavigate('/jasa-profesional')} className="flex items-center gap-2 text-xs font-bold text-violet-800"><ArrowLeft className="h-4 w-4"/> Jelajah Jasa Profesional</button>
      <header className="rounded-2xl bg-gradient-to-br from-[#200650] via-[#4B1687] to-[#7928CA] p-5 text-white shadow-sm">
        <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-violet-200">Ruang penyedia</p><h1 className="mt-1 text-xl font-extrabold">Dashboard Jasa Profesional</h1><p className="mt-1 text-xs text-violet-100">Kelola informasi dan pantau proses layananmu.</p></div><BriefcaseBusiness className="h-8 w-8 shrink-0 text-violet-200"/></div>
        <p className="mt-4 text-base font-bold">{profile?.display_name || user.user_metadata?.full_name || 'Penyedia Jasa Profesional'}</p>
        <p className="mt-1 text-xs text-violet-100">{profile?.headline || 'Lengkapi profil profesionalmu'}{profile?.city ? ' · '+profile.city : ''}</p>
      </header>

      {error && <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><AlertCircle className="h-4 w-4 shrink-0"/><span>{error}</span><button onClick={() => setRefreshKey((n) => n+1)} className="ml-auto shrink-0 font-bold underline">Muat ulang</button></div>}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-white p-3"><p className="text-[10px] text-slate-500">Total pengajuan</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{applications.length}</p></div>
        <div className="rounded-xl border border-slate-100 bg-white p-3"><p className="text-[10px] text-slate-500">Perlu perhatian</p><p className="mt-1 text-2xl font-extrabold text-amber-600">{pending}</p></div>
        <div className="rounded-xl border border-slate-100 bg-white p-3"><p className="text-[10px] text-slate-500">Layanan disetujui</p><p className="mt-1 text-2xl font-extrabold text-emerald-700">{approved.length}</p></div>
        <div className="rounded-xl border border-slate-100 bg-white p-3"><p className="text-[10px] text-slate-500">Aktif di katalog</p><p className="mt-1 text-2xl font-extrabold text-violet-700">{active.length}</p></div>
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-4">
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

      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="text-sm font-extrabold text-slate-900">Informasi profil</h2><p className="mt-1 text-[10px] text-slate-500">Perubahan profil diajukan untuk ditinjau Admin.</p></div>
          {pendingProfile && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-800">Menunggu review</span>}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[11px] font-semibold text-slate-600">Nama profesional<input value={profileDraft.display_name} onChange={e => setProfileDraft(v => ({...v,display_name:e.target.value}))} maxLength={100} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500"/></label>
          <label className="text-[11px] font-semibold text-slate-600">Kota layanan<input value={profileDraft.city} onChange={e => setProfileDraft(v => ({...v,city:e.target.value}))} maxLength={100} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500"/></label>
          <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">Judul keahlian<input value={profileDraft.headline} onChange={e => setProfileDraft(v => ({...v,headline:e.target.value}))} maxLength={200} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500"/></label>
          <label className="text-[11px] font-semibold text-slate-600 sm:col-span-2">Tentang / bio<textarea value={profileDraft.bio} onChange={e => setProfileDraft(v => ({...v,bio:e.target.value}))} rows={4} maxLength={2000} className="mt-1 w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500"/></label>
        </div>
        {pendingProfile && <p className="mt-2 text-[10px] text-slate-500">Usulan terakhir dikirim {new Date(pendingProfile.updated_at).toLocaleString('id-ID')}.</p>}
        {profileMessage && <p role="status" className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-700">{profileMessage}</p>}
        <button type="button" disabled={!profile || profileSaving} onClick={() => void saveProfileChanges()} className="mt-3 w-full rounded-xl bg-[#6819C8] px-4 py-3 text-xs font-bold text-white disabled:opacity-50">{profileSaving ? 'Mengirim usulan...' : 'Kirim perubahan untuk ditinjau'}</button>
        {!profile && <p className="mt-2 text-[10px] text-amber-700">Profil utama belum dibuat. Selesaikan pendaftaran terlebih dahulu.</p>}
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-extrabold text-slate-900">Status profil profesional</h2><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusTone(profile?.review_status || 'pending')}`}>{statusLabel[profile?.review_status || ''] || (profile ? profile.review_status : 'Belum dibuat')}</span></div>
        <div className="mt-3 flex items-start gap-2 text-xs text-slate-600"><ShieldCheck className="h-4 w-4 shrink-0 text-violet-700"/><span>{profile?.is_profile_complete ? 'Data profil utama sudah lengkap.' : 'Profil belum lengkap. Lengkapi data melalui halaman pengajuan.'} Perubahan nama, foto, kota, headline, atau bio dapat memicu pemeriksaan ulang oleh Admin.</span></div>
        <button onClick={() => onNavigate('/daftar-jasa-profesional')} className="mt-3 rounded-xl border border-violet-200 px-3 py-2.5 text-xs font-bold text-violet-800">Lihat / lengkapi profil dan pengajuan</button>
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex items-center justify-between"><h2 className="text-sm font-extrabold text-slate-900">Layanan saya</h2><span className="text-[10px] text-slate-500">{listings.length} layanan</span></div>
        {listings.length === 0 ? <div className="mt-3 rounded-xl bg-slate-50 p-4 text-center"><BriefcaseBusiness className="mx-auto h-6 w-6 text-slate-400"/><p className="mt-2 text-xs text-slate-600">Belum ada layanan yang diterbitkan.</p><button onClick={() => onNavigate('/daftar-jasa-profesional')} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white"><Plus className="h-4 w-4"/> Ajukan layanan</button></div>
          : <div className="mt-3 space-y-3">{listings.map((item) => <article key={item.id} className="rounded-xl border border-slate-100 p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="text-xs font-extrabold text-slate-900">{labels[item.subcategory_id] || 'Layanan profesional'}</h3><p className="mt-1 text-[10px] text-slate-500">{item.service_city} · {(item.delivery_modes || []).map((mode) => mode === 'online' ? 'Online' : 'Offline').join(' / ')}</p></div><span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${statusTone(item.approval_status)}`}>{statusLabel[item.approval_status] || item.approval_status}</span></div><p className="mt-2 text-xs font-bold text-violet-800">Rp {Number(item.rate_amount || 0).toLocaleString('id-ID')} · {getProfessionalPricingUnit(item.pricing_unit)?.label || 'tarif'}</p><p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-slate-600">{item.service_description}</p><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] text-slate-500">{item.is_active ? 'Ditampilkan aktif di katalog' : 'Tidak aktif di katalog'}</p>{item.approval_status === 'approved' && <button type="button" disabled={togglingId !== null} onClick={() => void toggleListing(item)} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[10px] font-bold disabled:opacity-50 ${item.is_active ? 'border border-rose-200 text-rose-700' : 'bg-violet-700 text-white'}`}><Power className="h-3.5 w-3.5"/>{togglingId === item.id ? 'Menyimpan...' : item.is_active ? 'Nonaktifkan' : 'Aktifkan layanan'}</button>}</div></article>)}</div>}
        {toggleError && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-[10px] text-rose-800">{toggleError}</p>}<p className="mt-3 rounded-lg bg-slate-50 p-3 text-[10px] leading-relaxed text-slate-600">Hanya layanan yang sudah disetujui Admin yang dapat diaktifkan atau dinonaktifkan. Mengubah status tidak mengubah persetujuan, harga, atau detail layanan.</p>
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <h2 className="text-sm font-extrabold text-slate-900">Riwayat pengajuan</h2>
        {applications.length === 0 ? <p className="mt-3 text-xs text-slate-500">Belum ada pengajuan. Mulai dengan mengajukan layanan profesional.</p> : <div className="mt-3 space-y-2">{applications.map((item) => <article key={item.id} className="rounded-xl border border-slate-100 p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-800">{labels[item.subcategory_id] || 'Jasa profesional'}</p><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${statusTone(item.status)}`}>{statusLabel[item.status] || item.status}</span></div><p className="mt-1 text-[10px] text-slate-500">{new Date(item.created_at).toLocaleString('id-ID')} · {item.service_city}</p>{item.admin_note && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[10px] text-amber-900">Catatan Admin: {item.admin_note}</p>}
              {applicationHistory[item.id]?.length ? <div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="mb-2 text-[10px] font-extrabold uppercase tracking-wide text-slate-500">Riwayat pemeriksaan</p><ol className="space-y-2">{applicationHistory[item.id].map((entry) => <li key={entry.id} className="border-l-2 border-violet-200 pl-3"><p className="text-[10px] font-bold text-slate-800">{entry.from_status ? (statusLabel[entry.from_status] || entry.from_status) + ' → ' : 'Pengajuan dibuat · '}{statusLabel[entry.to_status] || entry.to_status}</p><p className="mt-0.5 text-[9px] text-slate-500">{new Date(entry.created_at).toLocaleString('id-ID')} · {entry.actor_role === 'admin' ? 'Admin YUKU' : entry.actor_role === 'applicant' ? 'Penyedia' : 'Sistem'}</p>{entry.admin_note && <p className="mt-1 text-[10px] text-slate-600">Catatan: {entry.admin_note}</p>}</li>)}</ol></div> : null}
              {item.status === 'needs_revision' && <button onClick={() => onNavigate('/daftar-jasa-profesional')} className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-[10px] font-bold text-amber-900">Perbaiki pengajuan</button>}</article>)}</div>}
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex items-center gap-2"><Wallet className="h-4 w-4 text-violet-700"/><h2 className="text-sm font-extrabold text-slate-900">Pendapatan & pencairan</h2></div>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">Angka berikut dibaca dari ledger Jasa Profesional. Saldo tertahan belum dapat dicairkan sampai booking selesai dan lolos pemeriksaan sengketa.</p>
        {financeError ? <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">{financeError}</div> : <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] text-amber-800">Tertahan di escrow</p><p className="mt-1 text-sm font-extrabold text-amber-950">{formatRupiah(heldEarnings)}</p></div>
            <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[10px] text-emerald-800">Tersedia</p><p className="mt-1 text-sm font-extrabold text-emerald-950">{formatRupiah(availableEarnings)}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] text-slate-600">Dalam proses pencairan</p><p className="mt-1 text-sm font-extrabold text-slate-900">{formatRupiah(allocatedEarnings)}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] text-slate-600">Sudah dibayarkan</p><p className="mt-1 text-sm font-extrabold text-slate-900">{formatRupiah(paidEarnings)}</p></div>
          </div>
          {profile?.review_status === 'approved' && availableEarnings > 0 && <div className="mt-4 rounded-xl border border-violet-100 p-3">
            <h3 className="text-xs font-extrabold text-slate-900">Ajukan pencairan</h3>
            <p className="mt-1 text-[10px] text-slate-500">Permintaan akan dialokasikan dari saldo tersedia. Transfer tetap diproses manual oleh Admin Finance.</p>
            <label className="mt-3 block text-[10px] font-semibold text-slate-600">Nominal (rupiah)<input inputMode="numeric" value={payoutAmount} onChange={e => setPayoutAmount(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Contoh: 250000" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"/></label>
            <label className="mt-2 block text-[10px] font-semibold text-slate-600">Nama bank<input value={bankName} onChange={e => setBankName(e.target.value)} maxLength={100} placeholder="Nama bank" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"/></label>
            <label className="mt-2 block text-[10px] font-semibold text-slate-600">Nomor rekening<input inputMode="numeric" value={bankAccountNumber} onChange={e => setBankAccountNumber(e.target.value.replace(/[^0-9]/g, ''))} maxLength={40} placeholder="Nomor rekening" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"/></label>
            <label className="mt-2 block text-[10px] font-semibold text-slate-600">Nama pemilik rekening sesuai identitas terverifikasi<input value={bankAccountHolder} onChange={e => setBankAccountHolder(e.target.value)} maxLength={150} placeholder="Nama lengkap sesuai identitas" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"/></label>
            <button type="button" disabled={payoutSubmitting || !payoutAmount || !bankName.trim() || !bankAccountNumber.trim() || !bankAccountHolder.trim()} onClick={() => void submitPayoutRequest()} className="mt-3 w-full rounded-xl bg-[#6819C8] px-4 py-3 text-xs font-bold text-white disabled:opacity-50">{payoutSubmitting ? 'Mengirim permintaan...' : 'Ajukan pencairan'}</button>
          </div>}
          {payoutMessage && <p role="status" className="mt-3 rounded-xl bg-slate-50 p-3 text-[10px] text-slate-700">{payoutMessage}</p>}
          <div className="mt-4"><h3 className="text-xs font-extrabold text-slate-900">Riwayat pencairan</h3>
            {payouts.length === 0 ? <p className="mt-2 text-[10px] text-slate-500">Belum ada permintaan pencairan.</p> : <div className="mt-2 space-y-2">{payouts.map(item => <article key={item.id} className="rounded-xl border border-slate-100 p-3"><div className="flex items-start justify-between gap-2"><div><p className="text-[10px] font-bold text-slate-800">{item.payout_number}</p><p className="mt-1 text-xs font-extrabold text-slate-900">{formatRupiah(Number(item.amount))}</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-700">{({requested:'Menunggu Admin',processing:'Diproses',completed:'Selesai',rejected:'Ditolak',failed:'Gagal',cancelled:'Dibatalkan'} as Record<string,string>)[item.payout_status] || item.payout_status}</span></div><p className="mt-1 text-[9px] text-slate-500">{item.bank_name} · {new Date(item.created_at).toLocaleString('id-ID')}</p>{item.payout_reference && <p className="mt-1 text-[9px] text-slate-600">Referensi transfer: {item.payout_reference}</p>}{item.admin_note && <p className="mt-1 rounded-lg bg-amber-50 p-2 text-[9px] text-amber-900">Catatan Admin: {item.admin_note}</p>}</article>)}</div>}
          </div>
        </>}
      </section>
      <div className="flex flex-wrap gap-2"><button onClick={() => setRefreshKey((n) => n+1)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"><RefreshCw className="h-4 w-4"/> Perbarui data</button><button onClick={() => onNavigate('/jasa-profesional')} className="rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white">Lihat katalog jasa</button></div>
    </div>
  </main>;
};

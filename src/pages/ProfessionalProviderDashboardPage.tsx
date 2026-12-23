import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BriefcaseBusiness, CheckCircle2, Clock3, AlertCircle, FileText, Plus, RefreshCw, ShieldCheck, Power, Camera, Upload } from 'lucide-react';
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
interface QuoteRequest { id: string; service_id: string; customer_brief: string; status: string; offer_amount: number | null; offer_message: string | null; created_at: string; }
interface QuoteDraft { amount: string; message: string; }
interface FinancePayout { id: string; payout_number: string; amount: number; status: string; rejection_reason: string | null; created_at: string; paid_at: string | null; }
interface FinanceCompletion { id: string; booking_id: string; status: string; submitted_at: string; customer_response_deadline: string; customer_confirmed_at: string | null; }
interface FinanceDeliverable { id: string; booking_id: string; version: number; status: string; submitted_at: string; customer_decision_at: string | null; customer_feedback: string | null; updated_at: string; }
interface ProjectOrder { id: string; customer_brief: string; agreed_amount: number; project_deliverables: string[]; included_revisions: number; acceptance_criteria: string | null; status: string; customer_response_deadline: string | null; paymentStatus: string; latestDeliverable: { id: string; version: number; status: string; customer_feedback: string | null } | null; }
interface FinanceSummary { available_balance: number; held_balance: number; disputed_balance: number; paid_out_total: number; pending_payout_total: number; payout_requests: FinancePayout[]; completion_requests: FinanceCompletion[]; project_deliverables: FinanceDeliverable[]; }

const statusLabel: Record<string,string> = {
  pending: 'Menunggu pemeriksaan', under_review: 'Sedang diperiksa',
  approved: 'Disetujui', rejected: 'Ditolak', needs_revision: 'Perlu perbaikan',
  pending_review: 'Menunggu review ulang', suspended: 'Ditangguhkan',
};
const statusTone = (status: string) => status === 'approved' ? 'bg-emerald-50 text-emerald-700' : status === 'rejected' || status === 'suspended' ? 'bg-rose-50 text-rose-700' : status === 'needs_revision' ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-700';

export const ProfessionalProviderDashboardPage: React.FC<Props> = ({ onNavigate }) => {
  const { user, role, accessSnapshot, isAuthLoading } = useAuth();
  const professionalWorkspaceAvailable = accessSnapshot?.capabilities.professionalProvider?.status === 'approved';
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [quoteRequests, setQuoteRequests] = useState<QuoteRequest[]>([]);
  const [financeSummary, setFinanceSummary] = useState<FinanceSummary | null>(null);
  const [projectOrders, setProjectOrders] = useState<ProjectOrder[]>([]);
  const [projectNotes, setProjectNotes] = useState<Record<string,string>>({});
  const [projectFiles, setProjectFiles] = useState<Record<string,File[]>>({});
  const [projectSubmitId, setProjectSubmitId] = useState<string | null>(null);
  const [projectSubmitMessage, setProjectSubmitMessage] = useState('');
  const [financeError, setFinanceError] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutBankName, setPayoutBankName] = useState('');
  const [payoutAccountNumber, setPayoutAccountNumber] = useState('');
  const [payoutAccountHolder, setPayoutAccountHolder] = useState('');
  const [payoutSubmitting, setPayoutSubmitting] = useState(false);
  const [payoutMessage, setPayoutMessage] = useState('');
  const [quoteDrafts, setQuoteDrafts] = useState<Record<string, QuoteDraft>>({});
  const [quoteActionId, setQuoteActionId] = useState<string | null>(null);
  const [quoteActionError, setQuoteActionError] = useState('');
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
  const loadRequestId = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    if (!user) {
      setProfile(null); setApplications([]); setListings([]); setQuoteRequests([]);
      setLabels({}); setError(''); setLoading(false); return;
    }
    setLoading(true); setError('');
    try {
      const [profileResult, applicationResult, listingResult, categoryResult, quoteResult, financeResult, projectOrderResult] = await Promise.all([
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
        supabase.rpc('get_my_professional_provider_finance_summary'),
        supabase.from('professional_project_orders').select('id,customer_brief,agreed_amount,project_deliverables,included_revisions,acceptance_criteria,status,customer_response_deadline').eq('provider_id', user.id).order('created_at', { ascending: false }),
      ]);
      if (requestId !== loadRequestId.current) return;
      const quoteTableUnavailable = quoteResult.error?.code === '42P01' || quoteResult.error?.code === 'PGRST205';
      const failedSections = [
        profileResult.error && 'profil',
        applicationResult.error && 'riwayat pengajuan',
        listingResult.error && 'daftar layanan',
        categoryResult.error && 'kategori layanan',
        !quoteTableUnavailable && quoteResult.error && 'permintaan penawaran',
        projectOrderResult.error && projectOrderResult.error.code !== '42P01' && projectOrderResult.error.code !== 'PGRST205' && 'pesanan proyek',
      ].filter(Boolean);
      if (failedSections.length) {
        setProfile(null); setApplications([]); setListings([]); setQuoteRequests([]); setLabels({});
        setError(`Data dashboard belum dapat dimuat (${failedSections.join(', ')}). Periksa koneksi dan izin akun, lalu coba muat ulang.`);
        return;
      }
      setProfile(profileResult.data as ProviderProfile | null);
      setApplications((applicationResult.data || []) as Application[]);
      setListings((listingResult.data || []) as Listing[]);
      setQuoteRequests((quoteTableUnavailable ? [] : quoteResult.data || []) as QuoteRequest[]);
      const projectRows = projectOrderResult.error ? [] : (projectOrderResult.data || []) as any[];
      if (projectRows.length) {
        const orderIds = projectRows.map((row) => row.id);
        const [paymentRows, deliverableRows] = await Promise.all([
          supabase.from('professional_project_order_payments').select('project_order_id,status').in('project_order_id', orderIds),
          supabase.from('professional_project_order_deliverables').select('id,project_order_id,version,status,customer_feedback').in('project_order_id', orderIds).order('version', { ascending: false }),
        ]);
        if (paymentRows.error || deliverableRows.error) throw new Error('Status pembayaran atau hasil proyek belum dapat dimuat.');
        setProjectOrders(projectRows.map((row) => ({...row,paymentStatus: paymentRows.data?.find((p) => p.project_order_id === row.id)?.status || 'unpaid',latestDeliverable: deliverableRows.data?.find((d) => d.project_order_id === row.id) || null})) as ProjectOrder[]);
      } else setProjectOrders([]);
      if (financeResult.error) {
        setFinanceSummary(null);
        setFinanceError('Ringkasan saldo belum tersedia. Pembayaran Jasa Profesional tetap terkunci sampai alur transaksi lengkap diaktifkan.');
      } else {
        setFinanceSummary(financeResult.data as FinanceSummary);
        setFinanceError('');
      }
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

  const submitProjectDeliverable = async (order: ProjectOrder) => {
    if (!user || projectSubmitId) return;
    const note = (projectNotes[order.id] || '').trim();
    const files = projectFiles[order.id] || [];
    if (note.length < 10 || files.length > 10) { setProjectSubmitMessage('Ringkasan hasil minimal 10 karakter dan maksimal 10 bukti.'); return; }
    setProjectSubmitId(order.id); setProjectSubmitMessage('');
    const paths: string[] = [];
    try {
      for (const file of files) {
        if (file.size > 20 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)) throw new Error('Bukti harus JPG, PNG, WebP, atau PDF dengan ukuran maksimal 20 MB per file.');
        const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-100) || 'evidence';
        const storagePath = user.id + '/' + order.id + '/' + crypto.randomUUID() + '-' + safeName;
        const { error } = await supabase.storage.from('professional-project-deliverables').upload(storagePath, file, { upsert: false, contentType: file.type });
        if (error) throw error;
        paths.push(storagePath);
      }
      const { data, error } = await supabase.rpc('submit_professional_project_order_deliverable', { p_project_order_id: order.id, p_provider_note: note, p_evidence_paths: paths });
      if (error) throw error;
      if (!data?.success) throw new Error('Hasil proyek belum berhasil dikirim.');
      setProjectNotes((current) => ({ ...current, [order.id]: '' })); setProjectFiles((current) => ({ ...current, [order.id]: [] }));
      setProjectSubmitMessage('Hasil proyek berhasil dikirim. Customer memiliki waktu 24 jam untuk merespons.'); setRefreshKey((value) => value + 1);
    } catch (error) { if (paths.length) await supabase.storage.from('professional-project-deliverables').remove(paths); setProjectSubmitMessage(error instanceof Error ? error.message : 'Hasil proyek gagal dikirim.'); }
    finally { setProjectSubmitId(null); }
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

  const payoutRequestKey = useRef<{ fingerprint: string; key: string } | null>(null);

  const requestPayout = async () => {
    const amount = Number(payoutAmount);
    if (!Number.isSafeInteger(amount) || amount < 100000) {
      setPayoutMessage('Minimal pencairan adalah Rp100.000.');
      return;
    }
    if (!payoutBankName.trim() || !payoutAccountNumber.trim() || !payoutAccountHolder.trim() || payoutSubmitting) {
      setPayoutMessage('Lengkapi nama bank, nomor rekening, dan nama pemilik rekening.');
      return;
    }
    setPayoutSubmitting(true);
    setPayoutMessage('');
    try {
      // Reuse the same idempotency key when a network timeout makes the result
      // ambiguous; a changed payload receives a fresh key.
      const fingerprint = JSON.stringify([amount, payoutBankName.trim(), payoutAccountNumber.trim(), payoutAccountHolder.trim()]);
      if (payoutRequestKey.current?.fingerprint !== fingerprint) {
        payoutRequestKey.current = { fingerprint, key: crypto.randomUUID() };
      }
      const { error: rpcError } = await supabase.rpc('request_professional_provider_payout', {
        p_amount: amount,
        p_bank_name: payoutBankName.trim(),
        p_bank_account_number: payoutAccountNumber.trim(),
        p_bank_account_holder_name: payoutAccountHolder.trim(),
        p_idempotency_key: payoutRequestKey.current.key,
      });
      if (rpcError) throw new Error(rpcError.message || 'Permintaan pencairan belum berhasil.');
      setPayoutAmount('');
      setPayoutBankName('');
      setPayoutAccountNumber('');
      setPayoutAccountHolder('');
      payoutRequestKey.current = null;
      setPayoutMessage('Permintaan pencairan berhasil dikirim dan menunggu pemeriksaan Admin Finance.');
      setRefreshKey((n) => n + 1);
    } catch (err) {
      setPayoutMessage(err instanceof Error ? err.message : 'Permintaan pencairan belum berhasil. Periksa saldo dan coba lagi.');
    } finally {
      setPayoutSubmitting(false);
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
  if (!professionalWorkspaceAvailable) return <main className="min-h-[65vh] bg-[#F7F7F8] px-4 py-8"><section className="mx-auto max-w-xl rounded-2xl bg-white p-5"><h1 className="text-lg font-extrabold text-slate-900">Dashboard Jasa Profesional belum tersedia</h1><p className="mt-2 text-sm text-slate-600">Dashboard hanya dapat digunakan penyedia yang sudah disetujui. Silakan lanjutkan atau periksa status pengajuan Anda.</p><button onClick={() => onNavigate(role === 'admin' ? '/admin' : '/daftar-jasa-profesional')} className="mt-4 rounded-xl bg-[#6819C8] px-4 py-3 text-sm font-bold text-white">{role === 'admin' ? 'Buka Admin' : 'Buka Pengajuan Jasa Profesional'}</button></section></main>;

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

      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <h2 className="text-sm font-extrabold text-slate-900">Riwayat pengajuan</h2>
        {applications.length === 0 ? <p className="mt-3 text-xs text-slate-500">Belum ada pengajuan. Mulai dengan mengajukan layanan profesional.</p> : <div className="mt-3 space-y-2">{applications.map((item) => <article key={item.id} className="rounded-xl border border-slate-100 p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-800">{labels[item.subcategory_id] || 'Jasa profesional'}</p><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${statusTone(item.status)}`}>{statusLabel[item.status] || item.status}</span></div><p className="mt-1 text-[10px] text-slate-500">{new Date(item.created_at).toLocaleString('id-ID')} · {item.service_city}</p>{item.admin_note && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[10px] text-amber-900">Catatan Admin: {item.admin_note}</p>}{item.status === 'needs_revision' && <button onClick={() => onNavigate('/daftar-jasa-profesional')} className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-[10px] font-bold text-amber-900">Perbaiki pengajuan</button>}</article>)}</div>}
      </section>

      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <h2 className="text-sm font-extrabold text-slate-900">Pesanan proyek profesional</h2>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">Kirim hasil kerja dan bukti sesuai ruang lingkup yang disepakati. Customer memiliki 24 jam untuk merespons. Dana tetap ditahan sampai keputusan Finance.</p>
        {projectOrders.length === 0 ? <p className="mt-3 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-500">Belum ada pesanan proyek.</p> : <div className="mt-3 space-y-3">{projectOrders.map((order) => <article key={order.id} className="rounded-xl border border-slate-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-extrabold text-slate-900">Proyek · {order.id.slice(0,8).toUpperCase()}</p><span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-700">{order.status === "in_progress" ? "Sedang dikerjakan" : order.status === "customer_review" ? "Menunggu Customer" : order.status === "admin_review_required" ? "Pemeriksaan Admin" : order.status === "completion_review" ? "Pemeriksaan Finance" : order.status === "completed" ? "Selesai" : order.status === "disputed_hold" ? "Dana ditahan · sengketa" : order.status}</span></div>
          <p className="mt-2 text-[11px] text-slate-600">{order.customer_brief}</p>
          <p className="mt-1 text-[10px] text-slate-500">Nilai kesepakatan: Rp {Number(order.agreed_amount).toLocaleString("id-ID")} · Pembayaran: {order.paymentStatus === "settled_held" ? "Terverifikasi · dana ditahan" : order.paymentStatus === "released_to_provider" ? "Dana dilepas Finance" : order.paymentStatus === "pending_review" ? "Menunggu verifikasi QRIS" : order.paymentStatus}</p>
          {order.project_deliverables?.length > 0 && <ul className="mt-2 list-disc pl-5 text-[10px] text-slate-600">{order.project_deliverables.map((item,index)=><li key={index}>{item}</li>)}</ul>}
          {order.acceptance_criteria && <p className="mt-2 text-[10px] text-slate-500">Kriteria penerimaan: {order.acceptance_criteria}</p>}
          {order.latestDeliverable && <div className="mt-2 rounded-lg bg-slate-50 p-2 text-[10px]"><p className="font-bold text-slate-700">Hasil versi {order.latestDeliverable.version}: {order.latestDeliverable.status === "submitted" ? "Menunggu Customer" : order.latestDeliverable.status === "revision_requested" ? "Revisi diminta" : "Diterima · menunggu Finance"}</p>{order.latestDeliverable.customer_feedback && <p className="mt-1 text-amber-800">Catatan Customer: {order.latestDeliverable.customer_feedback}</p>}</div>}
          {order.status === "in_progress" && order.paymentStatus === "settled_held" && <div className="mt-3 space-y-2"><textarea value={projectNotes[order.id] || ""} onChange={(event)=>setProjectNotes((current)=>({...current,[order.id]:event.target.value}))} rows={3} maxLength={4000} placeholder="Ringkasan hasil kerja (minimal 10 karakter)" className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"/><label className="block text-[10px] font-semibold text-slate-600">Bukti hasil (maksimal 10 file, JPG/PNG/WebP/PDF, 20 MB per file)<input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(event)=>setProjectFiles((current)=>({...current,[order.id]:Array.from(event.target.files || [])}))} className="mt-2 block w-full text-[10px]"/></label><button type="button" disabled={projectSubmitId===order.id} onClick={()=>void submitProjectDeliverable(order)} className="rounded-lg bg-[#6819C8] px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50">{projectSubmitId===order.id ? "Mengirim hasil…" : "Kirim hasil proyek"}</button></div>}
        </article>)}</div>}
        {projectSubmitMessage && <p role="status" className="mt-3 rounded-lg bg-blue-50 p-3 text-[10px] text-blue-900">{projectSubmitMessage}</p>}
      </section>
      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900"><Clock3 className="h-4 w-4 text-violet-700"/> Saldo & transaksi Profesional</div>
        {financeError ? <p className="mt-3 rounded-xl bg-blue-50 p-3 text-[11px] leading-relaxed text-blue-900">{financeError}</p> : financeSummary ? <>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[10px] text-emerald-800">Tersedia</p><p className="mt-1 text-base font-extrabold text-emerald-900">Rp {Number(financeSummary.available_balance || 0).toLocaleString('id-ID')}</p></div>
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] text-amber-800">Ditahan</p><p className="mt-1 text-base font-extrabold text-amber-900">Rp {Number(financeSummary.held_balance || 0).toLocaleString('id-ID')}</p></div>
            <div className="rounded-xl bg-rose-50 p-3"><p className="text-[10px] text-rose-800">Dalam sengketa</p><p className="mt-1 text-base font-extrabold text-rose-900">Rp {Number(financeSummary.disputed_balance || 0).toLocaleString('id-ID')}</p></div>
            <div className="rounded-xl bg-violet-50 p-3"><p className="text-[10px] text-violet-800">Sudah dicairkan</p><p className="mt-1 text-base font-extrabold text-violet-900">Rp {Number(financeSummary.paid_out_total || 0).toLocaleString('id-ID')}</p></div>
          </div>
          <p className="mt-2 text-[10px] text-slate-500">Permintaan pencairan yang masih diproses: Rp {Number(financeSummary.pending_payout_total || 0).toLocaleString('id-ID')}. Saldo ditampilkan dari ledger server; dana ditahan dan dana sengketa tidak dapat dicairkan.</p>
          <div className="mt-4">
            <div className="mt-4 rounded-xl border border-violet-100 bg-violet-50/50 p-3">
              <h3 className="text-xs font-extrabold text-slate-900">Ajukan pencairan saldo</h3>
              <p className="mt-1 text-[10px] text-slate-600">Minimal Rp100.000. Hanya saldo tersedia yang dapat diminta; dana ditahan dan sengketa tidak bisa dicairkan.</p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input type="number" min="100000" step="1000" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} placeholder="Nominal pencairan (Rp)" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" />
                <input value={payoutBankName} onChange={(e) => setPayoutBankName(e.target.value)} placeholder="Nama bank" maxLength={100} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" />
                <input value={payoutAccountNumber} onChange={(e) => setPayoutAccountNumber(e.target.value)} placeholder="Nomor rekening" maxLength={40} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" />
                <input value={payoutAccountHolder} onChange={(e) => setPayoutAccountHolder(e.target.value)} placeholder="Nama pemilik rekening" maxLength={150} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" />
              </div>
              {payoutMessage && <p role="status" className="mt-2 text-[10px] text-slate-700">{payoutMessage}</p>}
              <button type="button" onClick={() => void requestPayout()} disabled={payoutSubmitting || Number(financeSummary.available_balance || 0) < 100000} className="mt-3 rounded-lg bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{payoutSubmitting ? 'Mengirim permintaan…' : 'Ajukan Pencairan'}</button>
            </div>
            <h3 className="text-xs font-extrabold text-slate-800">Riwayat pencairan</h3>
            {financeSummary.payout_requests.length === 0 ? <p className="mt-2 rounded-lg bg-slate-50 p-3 text-[10px] text-slate-500">Belum ada permintaan pencairan.</p> : <div className="mt-2 space-y-2">{financeSummary.payout_requests.map((item) => <article key={item.id} className="rounded-lg border border-slate-100 p-3"><div className="flex items-center justify-between gap-2"><p className="text-[11px] font-bold text-slate-800">{item.payout_number}</p><span className="rounded-full bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-700">{item.status === 'requested' ? 'Menunggu Admin' : item.status === 'processing' ? 'Diproses' : item.status === 'paid' ? 'Dibayar' : 'Ditolak'}</span></div><p className="mt-1 text-xs font-extrabold text-violet-800">Rp {Number(item.amount).toLocaleString('id-ID')}</p><p className="mt-1 text-[10px] text-slate-500">{new Date(item.created_at).toLocaleString('id-ID')}{item.paid_at ? ' · Dibayar '+new Date(item.paid_at).toLocaleString('id-ID') : ''}</p>{item.rejection_reason && <p className="mt-2 text-[10px] text-rose-700">Alasan: {item.rejection_reason}</p>}</article>)}</div>}
          </div>
          <div className="mt-4">
            <h3 className="text-xs font-extrabold text-slate-800">Penyelesaian layanan</h3>
            {financeSummary.completion_requests.length === 0 ? <p className="mt-2 rounded-lg bg-slate-50 p-3 text-[10px] text-slate-500">Belum ada permintaan penyelesaian.</p> : <div className="mt-2 space-y-2">{financeSummary.completion_requests.map((item) => <article key={item.id} className="rounded-lg border border-slate-100 p-3"><p className="text-[10px] font-bold text-slate-800">Booking {item.booking_id.slice(0,8).toUpperCase()}</p><p className="mt-1 text-[10px] text-slate-600">{item.status === 'awaiting_customer' ? 'Menunggu konfirmasi Customer' : item.status === 'admin_review_required' ? 'Masuk pemeriksaan Admin' : item.status === 'customer_confirmed_pending_finance' ? 'Menunggu pemeriksaan Finance' : item.status === 'admin_approved_pending_finance' ? 'Disetujui Admin · menunggu proses Finance' : item.status === 'admin_rejected' ? 'Ditolak Admin' : item.status}</p><p className="mt-1 text-[10px] text-slate-400">Batas respons Customer: {new Date(item.customer_response_deadline).toLocaleString('id-ID')}</p></article>)}</div>}
          </div>
          <div className="mt-4">
            <h3 className="text-xs font-extrabold text-slate-800">Hasil proyek & revisi</h3>
            {financeSummary.project_deliverables.length === 0 ? <p className="mt-2 rounded-lg bg-slate-50 p-3 text-[10px] text-slate-500">Belum ada hasil proyek yang dikirim.</p> : <div className="mt-2 space-y-2">{financeSummary.project_deliverables.map((item) => <article key={item.id} className="rounded-lg border border-slate-100 p-3"><div className="flex items-center justify-between gap-2"><p className="text-[10px] font-bold text-slate-800">Booking {item.booking_id.slice(0,8).toUpperCase()} · Versi {item.version}</p><span className="text-[9px] font-bold text-slate-600">{item.status === 'submitted' ? 'Menunggu Customer' : item.status === 'revision_requested' ? 'Perlu revisi' : 'Diterima · menunggu Finance'}</span></div>{item.customer_feedback && <p className="mt-2 text-[10px] text-amber-800">Catatan Customer: {item.customer_feedback}</p>}</article>)}</div>}
          </div>
        </> : <p className="mt-3 text-[11px] text-slate-500">Belum ada data saldo Profesional.</p>}
      </section>
      <div className="flex flex-wrap gap-2"><button onClick={() => setRefreshKey((n) => n+1)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700"><RefreshCw className="h-4 w-4"/> Perbarui data</button><button onClick={() => onNavigate('/jasa-profesional')} className="rounded-xl bg-[#6819C8] px-4 py-2.5 text-xs font-bold text-white">Lihat katalog jasa</button></div>
    </div>
  </main>;
};

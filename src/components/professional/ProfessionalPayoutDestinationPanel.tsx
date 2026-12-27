import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock3, FileText, Loader2, RefreshCw, ShieldCheck, Upload, XCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

type PanelMode = 'provider' | 'finance';

interface ProviderDestination {
  id: string;
  bank_name: string;
  account_holder_name: string;
  masked_account_number: string;
  status: 'pending_review' | 'verified' | 'rejected' | 'superseded' | string;
  rejection_reason: string | null;
  submitted_at: string;
  reviewed_at: string | null;
}

interface FinanceDestination {
  id: string;
  provider_user_id: string;
  provider_display_name: string;
  verified_legal_name: string;
  bank_name: string;
  bank_account_number: string;
  bank_account_holder_name: string;
  ownership_proof_path: string;
  status: string;
  submitted_at: string;
}

const BUCKET = 'professional-payout-verification-documents';
const statusLabel: Record<string, string> = {
  pending_review: 'Menunggu pemeriksaan Finance',
  verified: 'Rekening terverifikasi',
  rejected: 'Pengajuan ditolak',
  superseded: 'Digantikan rekening baru',
};

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export const ProfessionalPayoutDestinationPanel: React.FC<{ mode: PanelMode }> = ({ mode }) => {
  const { user } = useAuth();
  const [providerDestination, setProviderDestination] = useState<ProviderDestination | null>(null);
  const [financeItems, setFinanceItems] = useState<FinanceDestination[]>([]);
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [proofLoadingId, setProofLoadingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (mode === 'provider') {
        const { data, error: rpcError } = await supabase.rpc('get_my_professional_payout_destination');
        if (rpcError) throw rpcError;
        const result = data as ProviderDestination | null;
        setProviderDestination(result && result.id ? result : null);
      } else {
        const { data, error: rpcError } = await supabase.rpc('admin_list_professional_payout_destinations');
        if (rpcError) throw rpcError;
        setFinanceItems(Array.isArray(data) ? data as FinanceDestination[] : []);
      }
    } catch (loadError) {
      setError(errorText(loadError, 'Data rekening pencairan gagal dimuat.'));
    } finally {
      setLoading(false);
    }
  }, [mode, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitDestination = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !proofFile || saving) return;

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedTypes.includes(proofFile.type)) {
      setError('Bukti rekening harus berupa PDF, JPG, PNG, atau WebP.');
      return;
    }
    if (proofFile.size > 5 * 1024 * 1024) {
      setError('Ukuran bukti rekening maksimal 5 MB.');
      return;
    }
    const cleanAccountNumber = accountNumber.trim();
    if (!/^[0-9]{5,40}$/.test(cleanAccountNumber)) {
      setError('Nomor rekening harus berisi 5–40 angka tanpa spasi.');
      return;
    }
    if (bankName.trim().length < 2 || accountHolder.trim().length < 2) {
      setError('Nama bank dan nama pemilik rekening wajib diisi.');
      return;
    }

    const extensionByType: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
    };
    const objectPath = `${user.id}/ownership/${crypto.randomUUID()}.${extensionByType[proofFile.type]}`;

    setSaving(true);
    setError('');
    setMessage('');
    let uploadedProofPath: string | null = null;
    try {
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(objectPath, proofFile, {
        upsert: false,
        contentType: proofFile.type,
        cacheControl: '3600',
      });
      if (uploadError) throw uploadError;
      uploadedProofPath = objectPath;

      const { error: submitError } = await supabase.rpc('submit_professional_payout_destination', {
        p_bank_name: bankName.trim(),
        p_bank_account_number: cleanAccountNumber,
        p_bank_account_holder_name: accountHolder.trim(),
        p_ownership_proof_path: objectPath,
      });
      if (submitError) throw submitError;
      uploadedProofPath = null;

      setBankName('');
      setAccountNumber('');
      setAccountHolder('');
      setProofFile(null);
      setMessage('Pengajuan rekening berhasil dikirim. Rekening baru dapat dipakai setelah Finance memeriksa bukti kepemilikan.');
      await load();
    } catch (submitError) {
      if (uploadedProofPath) {
        const { error: cleanupError } = await supabase.storage.from(BUCKET).remove([uploadedProofPath]);
        if (cleanupError) console.error('Failed to clean up unsubmitted professional payout proof:', cleanupError);
      }
      setError(errorText(submitError, 'Pengajuan rekening belum berhasil dikirim.'));
    } finally {
      setSaving(false);
    }
  };

  const openProof = async (item: FinanceDestination) => {
    setProofLoadingId(item.id);
    setError('');
    try {
      const { data, error: signedUrlError } = await supabase.storage.from(BUCKET)
        .createSignedUrl(item.ownership_proof_path, 120);
      if (signedUrlError) throw signedUrlError;
      if (!data?.signedUrl) throw new Error('Tautan bukti rekening tidak tersedia.');
      setProofUrls((current) => ({ ...current, [item.id]: data.signedUrl }));
    } catch (proofError) {
      setError(errorText(proofError, 'Bukti rekening tidak dapat dibuka.'));
    } finally {
      setProofLoadingId(null);
    }
  };

  const reviewDestination = async (item: FinanceDestination, decision: 'verified' | 'rejected') => {
    const note = (reviewNotes[item.id] || '').trim();
    if (note.length < 5 || busyId) {
      setError('Catatan pemeriksaan wajib diisi minimal 5 karakter.');
      return;
    }
    setBusyId(item.id);
    setError('');
    setMessage('');
    try {
      const { error: reviewError } = await supabase.rpc('admin_review_professional_payout_destination', {
        p_destination_id: item.id,
        p_decision: decision,
        p_review_note: note,
      });
      if (reviewError) throw reviewError;
      setMessage(decision === 'verified' ? 'Rekening penyedia berhasil diverifikasi.' : 'Pengajuan rekening ditolak.');
      setReviewNotes((current) => ({ ...current, [item.id]: '' }));
      await load();
    } catch (reviewError) {
      setError(errorText(reviewError, 'Pemeriksaan rekening belum berhasil disimpan.'));
    } finally {
      setBusyId(null);
    }
  };

  if (mode === 'provider') {
    const isPending = providerDestination?.status === 'pending_review';
    return (
      <section className="rounded-2xl border border-slate-100 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Rekening pencairan</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">Rekening harus atas nama yang sama dengan KTP terverifikasi dan disetujui Finance.</p>
          </div>
          <ShieldCheck className="h-5 w-5 shrink-0 text-violet-700" />
        </div>

        {loading ? (
          <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat status rekening...</p>
        ) : providerDestination ? (
          <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">{statusLabel[providerDestination.status] || providerDestination.status}</span>
              {providerDestination.status === 'verified' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : providerDestination.status === 'rejected' ? <XCircle className="h-4 w-4 text-rose-600" /> : <Clock3 className="h-4 w-4 text-amber-600" />}
            </div>
            <p className="mt-2 text-xs font-semibold text-slate-800">{providerDestination.bank_name} · {providerDestination.masked_account_number}</p>
            <p className="mt-1 text-[11px] text-slate-600">Atas nama {providerDestination.account_holder_name}</p>
            {providerDestination.rejection_reason && <p className="mt-2 rounded-lg bg-rose-50 p-2 text-[11px] text-rose-800">Catatan Finance: {providerDestination.rejection_reason}</p>}
            <p className="mt-2 text-[10px] text-slate-500">Diajukan {new Date(providerDestination.submitted_at).toLocaleString('id-ID')}</p>
          </div>
        ) : (
          <p className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">Belum ada rekening pencairan yang diajukan.</p>
        )}

        {message && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-[11px] text-emerald-800">{message}</p>}
        {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[11px] text-rose-800">{error}</p>}

        {!loading && !isPending && (
          <form onSubmit={(event) => void submitDestination(event)} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <h3 className="text-xs font-extrabold text-slate-900">{providerDestination?.status === 'verified' ? 'Ajukan penggantian rekening' : 'Ajukan rekening pencairan'}</h3>
            <label className="block text-xs font-semibold text-slate-700">Nama bank
              <input required value={bankName} onChange={(event) => setBankName(event.target.value)} maxLength={100} placeholder="Contoh: BCA" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">Nomor rekening
              <input required value={accountNumber} onChange={(event) => setAccountNumber(event.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" pattern="[0-9]{5,40}" maxLength={40} placeholder="Masukkan angka saja" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs font-mono" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">Nama pemilik rekening
              <input required value={accountHolder} onChange={(event) => setAccountHolder(event.target.value)} maxLength={150} placeholder="Harus sama dengan nama legal KTP" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-xs" />
            </label>
            <label className="block text-xs font-semibold text-slate-700">Bukti kepemilikan rekening
              <span className="mt-1.5 flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-violet-200 px-3 py-3 text-xs font-semibold text-violet-800">
                <Upload className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{proofFile?.name || 'Pilih buku tabungan, rekening koran, atau aplikasi bank'}</span>
                <input type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={(event) => { setProofFile(event.target.files?.[0] || null); event.currentTarget.value = ''; }} />
              </span>
              <span className="mt-1 block text-[10px] font-normal text-slate-500">PDF, JPG, PNG, WebP · maksimal 5 MB. Pastikan nama dan nomor rekening terbaca.</span>
            </label>
            <p className="rounded-lg bg-amber-50 p-3 text-[10px] leading-relaxed text-amber-900">Finance akan mencocokkan nama pemilik, nomor rekening, dan nama bank pada bukti dengan data yang Anda kirim serta nama legal KTP terverifikasi. Jika mengganti rekening, rekening lama tetap berlaku sampai pengganti disetujui.</p>
            <button type="submit" disabled={saving || !proofFile} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-4 py-3 text-xs font-bold text-white disabled:opacity-50">
              {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Mengirim pengajuan...</> : 'Kirim untuk diperiksa Finance'}
            </button>
          </form>
        )}
        {!loading && isPending && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-[11px] text-amber-900">Pengajuan sedang diperiksa. Anda dapat mengirim rekening pengganti setelah pemeriksaan selesai.</p>}
        <button type="button" onClick={() => void load()} disabled={loading} className="mt-3 inline-flex items-center gap-2 text-[11px] font-bold text-slate-600 disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> Perbarui status rekening</button>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900">Verifikasi rekening penyedia Profesional</h2>
          <p className="mt-1 text-[11px] text-slate-500">Periksa bukti kepemilikan dan kecocokan dengan identitas KTP.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} aria-label="Muat ulang antrean rekening" className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-50"><RefreshCw className="h-4 w-4" /></button>
      </div>

      {message && <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-[11px] text-emerald-800">{message}</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-[11px] text-rose-800">{error}</p>}
      {loading ? (
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat antrean Finance...</p>
      ) : financeItems.length === 0 ? (
        <p className="mt-4 rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">Tidak ada rekening Profesional yang menunggu pemeriksaan.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {financeItems.map((item) => (
            <article key={item.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900">{item.provider_display_name || 'Penyedia Profesional'}</h3>
                  <p className="mt-1 text-[10px] text-slate-500">Diajukan {new Date(item.submitted_at).toLocaleString('id-ID')}</p>
                </div>
                <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-800">Menunggu pemeriksaan</span>
              </div>
              <div className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2">
                <div><p className="text-[10px] text-slate-500">Nama legal KTP terverifikasi</p><p className="mt-0.5 font-bold text-slate-900">{item.verified_legal_name}</p></div>
                <div><p className="text-[10px] text-slate-500">Nama pemilik rekening</p><p className="mt-0.5 font-bold text-slate-900">{item.bank_account_holder_name}</p></div>
                <div><p className="text-[10px] text-slate-500">Bank</p><p className="mt-0.5 font-bold text-slate-900">{item.bank_name}</p></div>
                <div><p className="text-[10px] text-slate-500">Nomor rekening</p><p className="mt-0.5 break-all font-mono font-bold text-slate-900">{item.bank_account_number}</p></div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void openProof(item)} disabled={proofLoadingId === item.id} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-violet-200 px-3 py-2 text-[11px] font-bold text-violet-800 disabled:opacity-50">
                  {proofLoadingId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                  Buka bukti rekening
                </button>
                {proofUrls[item.id] && <a href={proofUrls[item.id]} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-violet-800 underline">Lihat file</a>}
              </div>
              <label className="mt-3 block text-[11px] font-semibold text-slate-700">Catatan pemeriksaan (wajib, minimal 5 karakter)
                <textarea value={reviewNotes[item.id] || ''} onChange={(event) => setReviewNotes((current) => ({ ...current, [item.id]: event.target.value }))} rows={2} maxLength={500} className="mt-1.5 w-full rounded-lg border border-slate-200 p-2.5 text-xs" placeholder="Catat hasil pencocokan bukti rekening dan KTP." />
              </label>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void reviewDestination(item, 'rejected')} disabled={busyId === item.id} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700 disabled:opacity-50">
                  {busyId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />} Tolak
                </button>
                <button type="button" onClick={() => void reviewDestination(item, 'verified')} disabled={busyId === item.id} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50">
                  {busyId === item.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Setujui
                </button>
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Setujui hanya jika nama bank, nomor rekening, dan nama pemilik pada bukti sama dengan data pengajuan serta nama legal KTP. Jangan menyalin nomor rekening ke catatan umum.</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};

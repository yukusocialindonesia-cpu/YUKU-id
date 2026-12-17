import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Copy, Loader2, Upload } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatRupiah } from '../../utils/formatters';

type Props = {
  bookingId: string;
  amount: number;
  bookingStatus: string;
  paymentRoute?: string | null;
  onRouteClaimed?: (route: 'manual_bank_transfer') => void;
  expiresAt?: string;
};

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export const BankTransferCustomerPaymentPanel: React.FC<Props> = ({
  bookingId, amount, bookingStatus, paymentRoute, onRouteClaimed, expiresAt,
}) => {
  const [now, setNow] = useState(Date.now());
  const [instructions, setInstructions] = useState<any>(null);
  const [submission, setSubmission] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  // Prevent duplicate submissions from rapid taps before React commits the busy state.
  const submitLockRef = useRef(false);
  const onRouteClaimedRef = useRef(onRouteClaimed);
  onRouteClaimedRef.current = onRouteClaimed;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [{ data: bankData, error: bankError }, { data: proofData, error: proofError }] = await Promise.all([
          (supabase as any).rpc('get_bank_transfer_instructions', { p_booking_id: bookingId }),
          (supabase as any).from('bank_transfer_submissions')
            .select('status,admin_notes,created_at')
            .eq('booking_id', bookingId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        ]);
        if (bankError) throw bankError;
        if (proofError) throw proofError;
        const bank = Array.isArray(bankData) ? bankData[0] : bankData;
        if (!bank) throw new Error('Instruksi rekening bank belum tersedia.');
        if (alive) {
          setInstructions(bank);
          setSubmission(proofData);
          onRouteClaimedRef.current?.('manual_bank_transfer');
        }
      } catch (e: any) {
        if (alive) setError(e?.message || 'Gagal memuat instruksi transfer bank.');
      } finally {
        if (alive) setLoading(false);
      }
    };
    if (bookingStatus === 'pending_payment' && (!paymentRoute || paymentRoute === 'manual_bank_transfer')) load();
    else setLoading(false);
    return () => { alive = false; };
  }, [bookingId, bookingStatus, paymentRoute]);

  const left = expiresAt ? Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000)) : null;
  const countdown = left === null ? '' : `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;

  const submit = async () => {
    if (submitLockRef.current) return;
    if (left !== null && left <= 0) { setError('Waktu pembayaran sudah habis. Buat booking baru untuk melanjutkan.'); return; }
    if (!file) { setError('Pilih bukti transfer terlebih dahulu.'); return; }

    submitLockRef.current = true;
    setBusy(true); setError(''); setSuccess('');
    let uploadedPath = '';
    try {
      // Reconcile first: a previous request may already have been committed even
      // if the client did not receive its response.
      const { data: existingSubmission, error: existingSubmissionError } = await (supabase as any)
        .from('bank_transfer_submissions')
        .select('status,admin_notes,created_at')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingSubmissionError) throw existingSubmissionError;
      if (existingSubmission?.status === 'pending_review') {
        setSubmission(existingSubmission);
        setFile(null);
        setReference('');
        setSuccess('Bukti transfer sudah terkirim. Tunggu pemeriksaan Admin; Anda tidak perlu mengunggah ulang.');
        return;
      }

      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${bookingId}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('bank-transfer-payment-proofs')
        .upload(path, file, { upsert: false, contentType: file.type });
      if (uploadError) throw uploadError;
      uploadedPath = path;
      const { error: rpcError } = await (supabase as any).rpc('submit_bank_transfer_payment_proof', {
        p_booking_id: bookingId, p_proof_storage_path: path, p_claimed_amount: amount,
        p_transfer_reference: reference.trim() || null,
      });
      if (rpcError) throw rpcError;
      setSubmission({ status: 'pending_review', created_at: new Date().toISOString() });
      setFile(null); setReference('');
      setSuccess('Bukti transfer terkirim. Pembayaran menunggu verifikasi Admin.');
    } catch (e: any) {
      // A timeout can occur after the database committed the submission.
      // Never delete a proof that is already referenced by a saved submission.
      const { data: confirmedSubmission, error: reconciliationError } = await (supabase as any)
        .from('bank_transfer_submissions')
        .select('status,admin_notes,created_at')
        .eq('booking_id', bookingId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (confirmedSubmission?.status === 'pending_review') {
        setSubmission(confirmedSubmission);
        setFile(null);
        setReference('');
        setError('');
        setSuccess('Bukti transfer sudah tersimpan dan menunggu pemeriksaan Admin.');
      } else if (reconciliationError) {
        // If the reconciliation read also failed, the RPC may still have committed.
        // Keep the uploaded object rather than risk deleting a referenced payment proof;
        // a harmless orphan is safer than destroying evidence attached to a committed payment.
        setError('Status pengiriman belum dapat dipastikan. Bukti tetap disimpan sementara; muat ulang riwayat booking sebelum mencoba lagi.');
      } else {
        if (uploadedPath) {
          await supabase.storage.from('bank-transfer-payment-proofs').remove([uploadedPath]);
        }
        setError(e?.message || 'Gagal mengirim bukti transfer.');
      }
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  };

  if (bookingStatus !== 'pending_payment' || (paymentRoute && paymentRoute !== 'manual_bank_transfer')) return null;
  if (loading) return <div className="mt-3 rounded-xl border border-[#E5D9F5] bg-white p-3 text-xs text-slate-600">Memuat instruksi transfer bank...</div>;
  if (error && !instructions) return <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"><AlertCircle className="mr-1 inline h-4 w-4" />{error}</div>;
  if (submission?.status === 'pending_review') return <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900"><CheckCircle2 className="mr-1 inline h-4 w-4" />Bukti transfer sudah terkirim. Tunggu Admin memeriksa dana masuk; Anda tidak perlu mengirim ulang.</div>;
  if (submission?.status === 'approved') return <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"><CheckCircle2 className="mr-1 inline h-4 w-4" />Pembayaran telah diverifikasi.</div>;

  return <section className="mt-4 space-y-3 rounded-2xl border border-[#E7E7EB] bg-white p-3.5 shadow-sm ring-1 ring-[#8B5CF6]/10 sm:p-4">
    {left !== null && <div className={`rounded-lg px-3 py-2 text-center text-xs font-bold ${left < 180 ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-900'}`}>{left > 0 ? `Selesaikan pembayaran dalam ${countdown}` : 'Waktu pembayaran habis. Buat booking baru.'}</div>}
    <div><h4 className="text-sm font-extrabold text-slate-900">Transfer Bank YUKU</h4><p className="mt-1 text-xs text-slate-500">Transfer tepat sesuai nominal booking ke rekening berikut.</p></div>
    {instructions && <div className="space-y-3 rounded-xl border border-[#E7E7EB] bg-[#F4F4F6] p-3.5 text-xs sm:p-4">
      <div><span className="text-slate-500">Bank</span><strong className="block text-sm text-slate-900">{instructions.bank_name}</strong></div>
      <div className="flex items-center justify-between gap-2"><div><span className="text-slate-500">Nomor rekening</span><strong className="block select-all text-lg tracking-wide text-slate-900">{instructions.account_number}</strong></div><button type="button" onClick={() => navigator.clipboard?.writeText(instructions.account_number)} className="inline-flex items-center gap-1 min-h-10 rounded-xl border border-[#E7E7EB] bg-white px-3 py-2 font-bold text-[#6819C8] transition-colors hover:bg-[#F4F4F6]"><Copy className="h-3.5 w-3.5" /> Salin</button></div>
      <div><span className="text-slate-500">Atas nama</span><strong className="block text-sm text-slate-900">{instructions.account_holder}</strong></div>
      <div className="border-t border-slate-200 pt-2"><span className="text-slate-500">Total yang harus ditransfer</span><strong className="block text-2xl font-black text-purple-900">{formatRupiah(Number(instructions.gross_amount || amount))}</strong></div>
      {instructions.instructions && <p className="text-slate-600">{instructions.instructions}</p>}
      <p className="text-[10px] text-slate-500">Detail rekening ini dikunci untuk booking ini. Perubahan rekening oleh Admin tidak mengubah instruksi booking yang sedang berjalan.</p>
    </div>}
    {submission?.status === 'rejected' && <div className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800"><strong>Bukti perlu diperbaiki.</strong>{submission.admin_notes && <p className="mt-1">{submission.admin_notes}</p>}</div>}
    <label className="block text-xs font-bold text-slate-700">Bukti transfer (JPG/PNG/WebP/PDF, maks. 5 MB)
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="mt-2 block min-h-12 w-full rounded-xl border border-dashed border-[#D1D1D8] bg-[#F7F7F8] p-3 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#6819C8] file:px-3 file:py-2 file:font-bold file:text-white" disabled={busy || (left !== null && left <= 0)} onChange={e => { const selected = e.target.files?.[0] || null; setError(''); if (selected && (!ALLOWED_TYPES.includes(selected.type) || selected.size > MAX_PROOF_BYTES)) { setFile(null); setError('Format file tidak didukung atau ukuran melebihi 5 MB.'); } else setFile(selected); e.target.value = ''; }} />
    </label>
    {file && <p className="text-xs text-emerald-700">File dipilih: {file.name}</p>}
    <label className="block text-xs font-bold text-slate-700">Referensi transaksi (opsional)<input value={reference} onChange={e => setReference(e.target.value)} maxLength={100} className="mt-1 w-full min-h-11 rounded-xl border border-[#E7E7EB] p-2.5 font-normal outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/20" /></label>
    {error && <p className="text-xs text-rose-700">{error}</p>}{success && <p className="text-xs text-emerald-700">{success}</p>}
    <button type="button" onClick={submit} disabled={busy || !file || (left !== null && left <= 0)} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#53169D] to-[#6819C8] px-4 py-3 text-xs font-extrabold text-white shadow-md shadow-purple-200 transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/40 focus:ring-offset-2 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{busy ? 'Mengirim...' : 'Kirim Bukti Transfer'}</button>
    <p className="text-[10px] text-slate-500">Unggahan tidak otomatis mengesahkan pembayaran. Admin akan mencocokkan dana masuk sebelum booking masuk escrow.</p>
  </section>;
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Loader2, RefreshCw, Upload, XCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../common/Modal';
import { formatRupiah } from '../../utils/formatters';

export const QrisAdminPanel: React.FC = () => {
  const loadRequestIdRef = useRef(0);
  const [config, setConfig] = useState<any>(null); const [rows, setRows] = useState<any[]>([]); const [history, setHistory] = useState<any[]>([]);
  const [file, setFile] = useState<File | null>(null); const [merchant, setMerchant] = useState(''); const [identifier, setIdentifier] = useState('');
  const [instructions, setInstructions] = useState('Scan QRIS, bayar sesuai nominal, lalu unggah bukti pembayaran.');
  const [bookingStatus, setBookingStatus] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<{ row: any; approve: boolean } | null>(null); const [dialogNotes, setDialogNotes] = useState(''); const [dialogCustomerMessage, setDialogCustomerMessage] = useState(''); const [dialogRef, setDialogRef] = useState(''); const [dialogError, setDialogError] = useState('');
  const [active, setActive] = useState(false); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(false); const [loadError, setLoadError] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState('');
  const load = useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    const db = supabase as any;
    setLoading(true);
    try {
      const [cfgResult, pendingFirstPage, historyResult] = await Promise.all([
        db.from('qris_payment_settings').select('*').eq('id', true).maybeSingle(),
        db.from('qris_payment_submissions')
          .select('id,booking_id,customer_id,proof_storage_path,claimed_amount,transfer_reference,status,created_at,reviewed_at')
          .eq('status', 'pending_review')
          .order('created_at', { ascending: true })
          .range(0, 249),
        db.from('qris_payment_submissions')
          .select('id,booking_id,customer_id,proof_storage_path,claimed_amount,transfer_reference,status,created_at,reviewed_at')
          .neq('status', 'pending_review')
          .order('created_at', { ascending: false })
          .limit(50),
      ]);
      if (cfgResult.error) throw cfgResult.error;
      if (pendingFirstPage.error) throw pendingFirstPage.error;
      if (historyResult.error) throw historyResult.error;
      if (requestId !== loadRequestIdRef.current) return;
      const cfg = cfgResult.data;
      const pendingSubmissions = [...(pendingFirstPage.data || [])];
      for (let from = 250; (pendingFirstPage.data || []).length === 250; from += 250) {
        const { data: nextPage, error: pageError } = await db.from('qris_payment_submissions')
          .select('id,booking_id,customer_id,proof_storage_path,claimed_amount,transfer_reference,status,created_at,reviewed_at')
          .eq('status', 'pending_review')
          .order('created_at', { ascending: true })
          .range(from, from + 249);
        if (pageError) throw pageError;
        if (requestId !== loadRequestIdRef.current) return;
        pendingSubmissions.push(...(nextPage || []));
        if ((nextPage || []).length < 250) break;
      }
      const reviewedSubmissions = historyResult.data || [];
      const baseSubmissions = [...pendingSubmissions, ...reviewedSubmissions];
      const notesById = new Map<string, string | null>();
      for (let from = 0; from < baseSubmissions.length; from += 200) {
        const page = baseSubmissions.slice(from, from + 200);
        const notesResult = await db.rpc('admin_list_qris_submission_notes_finance', { p_submission_ids: page.map((r: any) => r.id) });
        if (notesResult.error) throw notesResult.error;
        (notesResult.data || []).forEach((r: any) => notesById.set(r.submission_id, r.admin_notes));
        if (requestId !== loadRequestIdRef.current) return;
      }
      const allPendingSubmissions = pendingSubmissions.map((r: any) => ({ ...r, admin_notes: notesById.get(r.id) || null }));
      const allReviewedSubmissions = reviewedSubmissions.map((r: any) => ({ ...r, admin_notes: notesById.get(r.id) || null }));
      const submissions = allPendingSubmissions.sort((a: any, b: any) => Date.parse(a.created_at) - Date.parse(b.created_at));
      const ids = Array.from(new Set(submissions.map((r: any) => r.booking_id)));
      const map: Record<string, string> = {};
      if (ids.length > 0) {
        const { data: bks, error: statusError } = await db.rpc('get_bank_transfer_booking_statuses', { p_booking_ids: ids });
        if (statusError) throw statusError;
        if (requestId !== loadRequestIdRef.current) return;
        (bks || []).forEach((b: any) => { map[b.id] = b.status; });
      }
      setConfig(cfg); setRows(submissions); setHistory(allReviewedSubmissions); setBookingStatus(map);
      if (cfg) { setMerchant(cfg.merchant_name || ''); setIdentifier(cfg.merchant_identifier || ''); setInstructions(cfg.instructions || ''); setActive(!!cfg.is_active); }
      setLoadError('');
    } catch (e: any) {
      if (requestId !== loadRequestIdRef.current) return;
      setLoadError(e?.message || 'Gagal memuat data QRIS. Periksa koneksi dan coba muat ulang.');
    } finally {
      if (requestId === loadRequestIdRef.current) setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  const save = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      let path = config?.image_path || null;
      if (file) {
        if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran QRIS maksimal 5 MB.');
        const ext = file.name.split('.').pop()?.toLowerCase() || 'png'; path = `versions/${Date.now()}-${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from('qris-payment-display').upload(path, file, { upsert: false, contentType: file.type });
        if (uploadError) throw uploadError;
      }
      const { error: rpcError } = await (supabase as any).rpc('admin_update_qris_settings_finance', { p_is_active: active, p_image_path: path, p_merchant_name: merchant, p_merchant_identifier: identifier, p_instructions: instructions });
      if (rpcError) throw rpcError;
      setMessage('Pengaturan QRIS berhasil disimpan. Gambar lama tetap tersimpan sebagai versi historis.'); setFile(null); await load();
    } catch (e: any) { setError(e?.message || 'Gagal menyimpan QRIS.'); } finally { setBusy(false); }
  };
  const openDialog = (row: any, approve: boolean) => { setDialog({ row, approve }); setDialogNotes(''); setDialogCustomerMessage(''); setDialogRef(''); setDialogError(''); };
  const closeDialog = () => { if (!busy) setDialog(null); };
  const confirmDialog = async () => {
    if (!dialog) return;
    const { row, approve } = dialog;
    if (!approve && !dialogCustomerMessage.trim()) { setDialogError('Alasan yang ditampilkan kepada Customer wajib diisi.'); return; }
    if (approve && !dialogRef.trim()) { setDialogError('Referensi transaksi wajib diisi.'); return; }
    setBusy(true); setError(''); setMessage(''); setDialogError('');
    try {
      const { error: rpcError } = await (supabase as any).rpc('admin_review_qris_payment_finance', { p_submission_id: row.id, p_approve: approve, p_admin_notes: dialogNotes.trim() || null, p_transfer_reference: approve ? dialogRef.trim() : null, p_customer_message: approve ? null : dialogCustomerMessage.trim() });
      if (rpcError) throw rpcError;
      setDialog(null);
      setMessage(approve ? 'Pembayaran disahkan dan masuk escrow.' : 'Bukti ditolak; Customer dapat mengirim bukti baru.');
      await load();
    } catch (e: any) {
      setDialogError(e?.message || 'Gagal memproses verifikasi pembayaran.');
    } finally {
      setBusy(false);
    }
  };
  const actionableRows = rows.filter(r => bookingStatus[r.booking_id] === 'pending_payment');
  const staleRows = rows.filter(r => bookingStatus[r.booking_id] !== 'pending_payment');
  const imageUrl = config?.image_path ? supabase.storage.from('qris-payment-display').getPublicUrl(config.image_path).data.publicUrl : '';
  return <div className="space-y-4">
    <details className="rounded-2xl border border-slate-200 bg-white group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4">
        <span><strong className="block text-sm text-slate-900">Pengaturan QRIS</strong><span className="text-xs text-slate-500">Buka jika ingin mengubah QRIS</span></span>
        <span className="text-xs font-bold text-purple-700 group-open:hidden">Buka</span><span className="hidden text-xs font-bold text-purple-700 group-open:inline">Tutup</span>
      </summary>
      <div className="space-y-3 border-t border-slate-100 p-3 sm:p-4">
      <p className="text-xs text-slate-500">Admin dapat mengganti gambar kapan saja. Setiap gambar memakai path versi baru agar catatan lama tidak berubah.</p>
      {imageUrl && <img src={imageUrl} alt="QRIS aktif" className="max-h-64 max-w-full rounded-xl border border-slate-200 bg-white object-contain p-2" />}
      <label className="block text-xs font-bold">Ganti gambar QRIS (opsional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" /></label>
      <label className="block text-xs font-bold">Nama merchant<input value={merchant} onChange={e => setMerchant(e.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border p-2 font-normal" /></label>
      <label className="block text-xs font-bold">ID merchant / NMID<input value={identifier} onChange={e => setIdentifier(e.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border p-2 font-normal" /></label>
      <label className="block text-xs font-bold">Instruksi pembayaran<textarea value={instructions} onChange={e => setInstructions(e.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-lg border p-2 font-normal" /></label>
      <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> Aktifkan QRIS untuk Customer</label>
      <button onClick={save} disabled={busy || (active && !file && !config?.image_path)} className="inline-flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Simpan Pengaturan QRIS</button>
      </div>
    </details>
    {message && <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{message}</p>}{error && <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}{loadError && <div role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">Gagal memuat data QRIS: {loadError} <button type="button" onClick={load} disabled={loading} className="ml-2 font-bold underline">Coba lagi</button></div>}
    <section className="space-y-3"><div className="flex items-center justify-between"><h3 className="font-extrabold text-slate-900">Bukti Menunggu Verifikasi ({actionableRows.length})</h3><button onClick={load} disabled={loading} className="inline-flex items-center gap-1 text-xs font-bold text-purple-700 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> {loading ? 'Memuat...' : 'Muat ulang'}</button></div>
      {loading && rows.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">Memuat data pembayaran...</p>}
      {!loading && !loadError && actionableRows.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">Belum ada bukti pembayaran yang menunggu pemeriksaan.</p>}
      {actionableRows.map(row => <QrisReviewCard key={row.id} row={row} busy={busy} onReview={openDialog} />)}
    </section>
    {staleRows.length > 0 && <section className="space-y-3"><h3 className="font-extrabold text-slate-500">Bukti dari booking yang sudah tidak aktif ({staleRows.length})</h3>
      <p className="text-xs text-slate-500">Booking ini sudah dibatalkan atau kedaluwarsa sehingga tidak bisa diverifikasi. Jika Customer sudah terlanjur membayar, tangani lewat proses refund.</p>
      {staleRows.map(row => <QrisReviewCard key={row.id} row={row} busy={busy} onReview={openDialog} inactiveStatus={bookingStatus[row.booking_id] || 'tidak diketahui'} />)}
    </section>}
    <section className="space-y-3">
      <h3 className="font-extrabold text-slate-900">Riwayat Verifikasi QRIS (50 terbaru)</h3>
      {history.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">Belum ada bukti QRIS yang selesai diperiksa.</p>
      ) : history.map(row => (
        <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="break-all">Booking: {row.booking_id}</strong>
            <span className={row.status === 'approved' ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>
              {row.status === 'approved' ? 'Disetujui' : 'Ditolak'}
            </span>
          </div>
          <p className="mt-1">Nominal: <strong>{formatRupiah(Number(row.claimed_amount))}</strong>{row.transfer_reference ? ` • Referensi: ${row.transfer_reference}` : ''}</p>
          {row.admin_notes && <p className="mt-1 text-slate-500">Catatan Finance: {row.admin_notes}</p>}
          <p className="mt-1 text-[10px] text-slate-400">Diajukan: {new Date(row.created_at).toLocaleString('id-ID')}{row.reviewed_at ? ` • Diperiksa: ${new Date(row.reviewed_at).toLocaleString('id-ID')}` : ''}</p>
        </article>
      ))}
    </section>
    <Modal
      isOpen={Boolean(dialog)}
      onClose={closeDialog}
      closeOnEscape={!busy}
      title={dialog?.approve ? 'Verifikasi & Setujui Pembayaran' : 'Tolak Bukti Pembayaran'}
      footer={dialog && <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={closeDialog} disabled={busy} className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-50 sm:w-auto">Batal</button>
        <button type="button" onClick={confirmDialog} disabled={busy} className={`inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-lg px-4 py-2 text-xs font-bold text-white disabled:opacity-50 sm:w-auto ${dialog.approve ? 'bg-emerald-600' : 'bg-rose-600'}`}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{dialog.approve ? 'Setujui' : 'Tolak'}</button>
      </div>}
    >
      {dialog && <div className="space-y-3">
        <p className="text-xs leading-relaxed text-slate-500">Nominal: <strong>{formatRupiah(Number(dialog.row.claimed_amount))}</strong>{dialog.approve ? ' — pastikan dana benar-benar sudah masuk di akun merchant/bank.' : ''}</p>
        <label className="block text-xs font-bold text-slate-700">Catatan internal Finance (opsional, tidak ditampilkan ke Customer)<textarea value={dialogNotes} onChange={e => setDialogNotes(e.target.value)} rows={3} maxLength={500} className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" /></label>
        {!dialog.approve && <label className="block text-xs font-bold text-slate-700">Alasan penolakan untuk Customer (wajib)<textarea value={dialogCustomerMessage} onChange={e => setDialogCustomerMessage(e.target.value)} rows={3} maxLength={500} className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" /></label>}
        {dialog.approve && <label className="block text-xs font-bold text-slate-700">Referensi transaksi di akun merchant/bank (wajib)<input value={dialogRef} onChange={e => setDialogRef(e.target.value)} maxLength={100} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" /></label>}
        {dialogError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{dialogError}</p>}
      </div>}
    </Modal>
  </div>;
};

const QrisReviewCard: React.FC<{ row: any; busy: boolean; onReview: (row: any, approve: boolean) => void; inactiveStatus?: string }> = ({ row, busy, onReview, inactiveStatus }) => {
  const [url, setUrl] = useState('');
  const [proofError, setProofError] = useState('');
  useEffect(() => {
    let alive = true;
    setUrl('');
    setProofError('');
    supabase.storage.from('qris-payment-proofs').createSignedUrl(row.proof_storage_path, 300)
      .then(({ data, error: signedUrlError }) => {
        if (!alive) return;
        if (signedUrlError || !data?.signedUrl) {
          setProofError(signedUrlError?.message || 'Tautan bukti pembayaran tidak tersedia.');
          return;
        }
        setUrl(data.signedUrl);
      })
      .catch((e: any) => {
        if (alive) setProofError(e?.message || 'Gagal memuat tautan bukti pembayaran.');
      });
    return () => { alive = false; };
  }, [row.proof_storage_path]);
  return <article className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0"><p className="font-bold text-slate-800">Booking</p><p className="break-all font-mono text-[10px] text-slate-500">{row.booking_id}</p></div>
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-700"><Clock className="h-3 w-3" /> Menunggu</span>
    </div>
    <div className="mt-2 flex items-center justify-between gap-2"><span className="text-slate-500">Nominal pembayaran</span><strong className="text-sm text-slate-900">{formatRupiah(Number(row.claimed_amount))}</strong></div>
    {row.transfer_reference && <p className="mt-1 break-all text-slate-500">Referensi Customer: {row.transfer_reference}</p>}
    {url ? <a href={url} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-3 rounded-lg bg-slate-50 p-2 text-purple-700">
      <img src={url} alt="Pratinjau bukti pembayaran QRIS" className="h-24 w-20 shrink-0 rounded-md border border-slate-200 bg-white object-contain" />
      <span><strong className="block">Lihat bukti pembayaran</strong><span className="text-[10px] text-slate-500">Ketuk foto untuk memperbesar</span></span>
    </a> : proofError ? <p role="alert" className="mt-2 rounded-lg bg-rose-50 p-2 text-rose-700">Bukti tidak dapat dimuat: {proofError}</p> : <p className="mt-2 text-slate-500">Memuat pratinjau bukti pembayaran...</p>}
    {inactiveStatus ? <p className="mt-2 rounded-lg bg-slate-100 p-2 text-slate-600">Status booking: <strong>{inactiveStatus}</strong> — tidak bisa diverifikasi.</p> : <div className="mt-3 grid grid-cols-2 gap-2">
      <button disabled={busy} onClick={() => onReview(row, true)} className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-2.5 font-bold text-white disabled:opacity-50"><CheckCircle2 className="h-4 w-4" /> Setujui</button>
      <button disabled={busy} onClick={() => onReview(row, false)} className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-2 py-2.5 font-bold text-white disabled:opacity-50"><XCircle className="h-4 w-4" /> Tolak</button>
    </div>}
  </article>;
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock3, CreditCard, Loader2, RefreshCw, Wallet } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

interface PayoutRow {
  id: string; payout_number: string; amount: number | string; status: string;
  rejection_reason: string | null; created_at: string; paid_at: string | null;
}
interface FinanceSummary {
  available_balance: number | string; held_balance: number | string;
  disputed_balance: number | string; paid_out_total: number | string;
  pending_payout_total: number | string; payout_requests: PayoutRow[];
}
const numberOf = (value: number | string | null | undefined) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const rupiah = (value: number) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
}).format(Math.max(0, Math.trunc(value)));
const statusMap: Record<string, { label: string; tone: string }> = {
  requested: { label: 'Menunggu Finance', tone: 'bg-amber-50 text-amber-800' },
  processing: { label: 'Sedang diproses', tone: 'bg-blue-50 text-blue-800' },
  paid: { label: 'Berhasil ditransfer', tone: 'bg-emerald-50 text-emerald-800' },
  completed_provider_confirmed: { label: 'Berhasil ditransfer', tone: 'bg-emerald-50 text-emerald-800' },
  rejected: { label: 'Ditolak', tone: 'bg-rose-50 text-rose-800' },
  failed: { label: 'Transfer gagal', tone: 'bg-rose-50 text-rose-800' },
};

export const ProfessionalProviderFinancePanel: React.FC = () => {
  const { user } = useAuth();
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [destinationVerified, setDestinationVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [amount, setAmount] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async (quiet = false) => {
    const id = ++requestId.current;
    if (!user?.id) {
      setSummary(null); setDestinationVerified(false); setLoading(false); return;
    }
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const [finance, destination] = await Promise.all([
        supabase.rpc('get_my_professional_provider_finance_summary'),
        supabase.rpc('get_my_professional_payout_destination'),
      ]);
      if (id !== requestId.current) return;
      if (finance.error) throw finance.error;
      const data = finance.data as FinanceSummary | null;
      if (!data || typeof data !== 'object') throw new Error('Ringkasan keuangan belum tersedia.');
      setSummary({ ...data, payout_requests: Array.isArray(data.payout_requests) ? data.payout_requests : [] });
      setDestinationVerified(!destination.error && (destination.data as { status?: string } | null)?.status === 'verified');
      if (destination.error) setError('Saldo berhasil dimuat, tetapi status rekening belum dapat diperiksa. Coba perbarui kembali.');
    } catch (e) {
      if (id !== requestId.current) return;
      setSummary(null); setDestinationVerified(false);
      setError(e instanceof Error ? e.message : 'Ringkasan keuangan gagal dimuat.');
    } finally {
      if (id === requestId.current) { setLoading(false); setRefreshing(false); }
    }
  }, [user?.id]);

  useEffect(() => {
    void load();
    return () => { requestId.current += 1; };
  }, [load]);

  const available = Math.max(0, numberOf(summary?.available_balance));
  const requestedAmount = Number(amount);
  const validAmount = /^\\d+$/.test(amount) && Number.isSafeInteger(requestedAmount)
    && requestedAmount >= 100000 && requestedAmount <= available;
  const canSubmit = destinationVerified && validAmount && !submitting && !loading;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !canSubmit) return;
    setSubmitting(true); setError(''); setMessage('');
    try {
      const { error: rpcError } = await supabase.rpc('request_professional_payout', {
        p_amount: requestedAmount, p_idempotency_key: idempotencyKey,
      });
      if (rpcError) throw rpcError;
      setMessage('Permintaan pencairan berhasil diajukan. Tim Finance YUKU akan memeriksa dan memproses transfer secara manual.');
      setAmount(''); setShowForm(false); setIdempotencyKey(crypto.randomUUID());
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Permintaan belum berhasil dikirim. Periksa riwayat sebelum mencoba kembali.');
    } finally { setSubmitting(false); }
  };

  return (
    <section className="rounded-2xl border border-violet-100 bg-white p-4 shadow-sm" aria-labelledby="professional-finance-title">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="professional-finance-title" className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Wallet className="h-4 w-4 text-violet-700" /> Saldo & pencairan
          </h2>
          <p className="mt-1 text-[11px] text-slate-500">Ringkasan penghasilan dan status transfer jasa profesional.</p>
        </div>
        <button type="button" onClick={() => void load(true)} disabled={loading || refreshing}
          aria-label="Perbarui saldo dan riwayat pencairan"
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-[11px] font-bold text-slate-600 disabled:opacity-50">
          {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Perbarui
        </button>
      </div>

      {loading ? (
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat ringkasan keuangan...</p>
      ) : !summary ? (
        <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-800">
          <p className="flex items-center gap-2 font-semibold"><AlertCircle className="h-4 w-4" /> Saldo belum dapat ditampilkan.</p>
          <p className="mt-1">{error || 'Coba perbarui data beberapa saat lagi.'}</p>
          <button type="button" onClick={() => void load()} className="mt-2 font-bold underline">Coba lagi</button>
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-xl bg-[#6819C8] p-3.5 text-white">
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Saldo siap dicairkan</p>
            <p className="mt-1 text-2xl font-black leading-tight tabular-nums">{rupiah(available)}</p>
            <p className="mt-1 text-[10px] text-white/80">Minimal pencairan Rp100.000. Dana tersedia setelah penyelesaian dan pemeriksaan.</p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {[
              ['Dalam penahanan', summary.held_balance],
              ['Dalam sengketa', summary.disputed_balance],
              ['Menunggu transfer', summary.pending_payout_total],
              ['Sudah ditransfer', summary.paid_out_total],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <p className="text-[10px] font-semibold text-slate-500">{label}</p>
                <p className="mt-1 text-sm font-extrabold tabular-nums text-slate-900">{rupiah(numberOf(value as number | string))}</p>
              </div>
            ))}
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-[11px] text-amber-900">{error}</p>}
          {message && <p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-emerald-50 p-3 text-[11px] text-emerald-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{message}</p>}

          <div className="mt-3">
            {!showForm ? (
              <button type="button" onClick={() => { setShowForm(true); setMessage(''); }}
                disabled={!destinationVerified || available < 100000}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#6819C8] px-4 py-3 text-xs font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500">
                <CreditCard className="h-4 w-4" /> Ajukan pencairan
              </button>
            ) : (
              <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-xl border border-violet-100 bg-violet-50/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-slate-900">Nominal pencairan</h3>
                  <button type="button" onClick={() => { setAmount(String(available)); setIdempotencyKey(crypto.randomUUID()); }}
                    disabled={available < 100000} className="text-[10px] font-bold text-violet-800 underline">Gunakan saldo tersedia</button>
                </div>
                <label className="block text-[11px] font-semibold text-slate-700">
                  Nominal (Rupiah)
                  <input type="text" inputMode="numeric" autoComplete="off" value={amount}
                    onChange={(event) => { setAmount(event.target.value.replace(/[^0-9]/g, '')); setIdempotencyKey(crypto.randomUUID()); }}
                    placeholder="Minimal 100000" className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold tabular-nums text-slate-900" />
                </label>
                <p className="text-[10px] text-slate-500">Saldo tersedia {rupiah(available)}. Rekening terverifikasi akan digunakan otomatis.</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowForm(false)} disabled={submitting}
                    className="min-h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600">Batal</button>
                  <button type="submit" disabled={!canSubmit}
                    className="min-h-10 flex-1 rounded-xl bg-[#6819C8] px-3 text-xs font-bold text-white disabled:opacity-40">
                    {submitting ? <span className="inline-flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Mengirim...</span> : 'Kirim permintaan'}
                  </button>
                </div>
                {amount && !validAmount && <p className="text-[10px] text-rose-700">Nominal minimal Rp100.000 dan tidak boleh melebihi saldo tersedia.</p>}
              </form>
            )}
            {!destinationVerified && <p className="mt-2 text-center text-[10px] text-slate-500">Verifikasi rekening pada bagian Rekening pencairan di bawah sebelum mengajukan.</p>}
            {destinationVerified && available < 100000 && <p className="mt-2 text-center text-[10px] text-slate-500">Pencairan tersedia setelah saldo mencapai minimal Rp100.000.</p>}
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold text-slate-900">Riwayat pencairan</h3>
              <span className="text-[10px] text-slate-400">20 terakhir</span>
            </div>
            {summary.payout_requests.length === 0 ? (
              <div className="mt-2 rounded-xl bg-slate-50 p-3 text-center">
                <Clock3 className="mx-auto h-5 w-5 text-slate-300" />
                <p className="mt-1 text-[11px] text-slate-500">Belum ada permintaan pencairan.</p>
              </div>
            ) : (
              <div className="mt-2 divide-y divide-slate-100">
                {summary.payout_requests.map((item) => {
                  const status = statusMap[item.status] || { label: item.status, tone: 'bg-slate-100 text-slate-700' };
                  return (
                    <article key={item.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-bold text-slate-800">{item.payout_number}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">{new Date(item.created_at).toLocaleString('id-ID')}</p>
                        {item.rejection_reason && <p className="mt-1 text-[10px] text-rose-700">{item.rejection_reason}</p>}
                        {item.paid_at && <p className="mt-1 text-[10px] text-emerald-700">Ditransfer {new Date(item.paid_at).toLocaleString('id-ID')}</p>}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-extrabold tabular-nums text-slate-900">{rupiah(numberOf(item.amount))}</p>
                        <span className={`mt-1 inline-flex rounded-full px-2 py-1 text-[9px] font-bold ${status.tone}`}>{status.label}</span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};

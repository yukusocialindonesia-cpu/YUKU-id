import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Loader2, Wallet, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { formatRupiah } from '../../utils/formatters';

interface ProfessionalPayout {
  id: string;
  payout_number: string;
  provider_user_id: string;
  amount: number;
  bank_name: string;
  bank_account_number: string;
  bank_account_holder_name: string;
  payout_status: 'requested' | 'processing' | 'rejected' | 'paid';
  rejection_reason: string | null;
  payout_provider_ref: string | null;
  created_at: string;
  provider_display_name: string;
  provider_city: string | null;
}

export const AdminProfessionalPayoutQueue: React.FC = () => {
  const { role, adminAccess, isAuthLoading } = useAuth();
  const [rows, setRows] = useState<ProfessionalPayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [references, setReferences] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const canFinance = role === 'admin' && !!adminAccess &&
    (adminAccess.isSuperAdmin || adminAccess.permissions.includes('finance'));

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('admin_list_professional_provider_payouts');
    if (rpcError) {
      setRows([]);
      setError(rpcError.message || 'Antrean pencairan Profesional gagal dimuat.');
    } else {
      setRows((Array.isArray(data) ? data : []) as ProfessionalPayout[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canFinance) {
      setRows([]);
      setLoading(false);
      return;
    }
    void load();
  }, [isAuthLoading, canFinance, load]);

  const process = async (row: ProfessionalPayout, status: 'processing' | 'rejected' | 'paid') => {
    if (status === 'rejected' && (reasons[row.id] || '').trim().length < 5) {
      setError('Alasan penolakan minimal 5 karakter.');
      return;
    }
    if (status === 'paid' && (references[row.id] || '').trim().length < 3) {
      setError('Referensi transfer wajib diisi setelah dana benar-benar dikirim.');
      return;
    }
    setActingId(row.id);
    setError('');
    setSuccess('');
    const { error: actionError } = await supabase.rpc('admin_process_professional_provider_payout', {
      p_payout_id: row.id,
      p_new_status: status,
      p_rejection_reason: status === 'rejected' ? reasons[row.id].trim() : null,
      p_provider_reference: status === 'paid' ? references[row.id].trim() : null,
    });
    if (actionError) {
      setError(actionError.message);
    } else {
      setSuccess('Status pencairan Profesional berhasil diperbarui.');
      await load();
    }
    setActingId(null);
  };

  if (isAuthLoading || loading) {
    return <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Memuat antrean pencairan Profesional…</div>;
  }
  if (!canFinance) return null;

  return (
    <section className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/40 p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900"><Wallet className="h-4 w-4 text-violet-700" /> Pencairan Penyedia Profesional</h3>
          <p className="mt-1 text-[11px] text-slate-500">Antrean terpisah dari pencairan Talent Activity. Maksimal 100 permintaan terbaru.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"><RefreshCw className="h-4 w-4" /></button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800"><AlertCircle className="mr-1 inline h-4 w-4" />{error}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{success}</p>}
      {rows.length === 0 && !error ? <p className="rounded-lg bg-white p-4 text-xs text-slate-500">Belum ada permintaan pencairan penyedia Profesional.</p> : (
        <div className="space-y-3">
          {rows.map((row) => (
            <article key={row.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="font-mono text-xs font-bold text-violet-900">{row.payout_number}</p><p className="mt-1 text-sm font-bold text-slate-900">{row.provider_display_name || 'Penyedia Profesional'}</p><p className="text-[10px] text-slate-500">{row.provider_city || 'Lokasi tidak tersedia'} · {new Date(row.created_at).toLocaleString('id-ID')}</p></div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700">{row.payout_status === 'requested' ? 'Menunggu Admin' : row.payout_status === 'processing' ? 'Diproses' : row.payout_status === 'paid' ? 'Sudah dibayar' : 'Ditolak'}</span>
              </div>
              <div className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2">
                <div><span className="text-slate-500">Bank</span><p className="font-semibold text-slate-800">{row.bank_name}</p></div>
                <div><span className="text-slate-500">Nomor rekening</span><p className="break-all font-mono font-semibold text-slate-800">{row.bank_account_number}</p></div>
                <div><span className="text-slate-500">Atas nama</span><p className="font-semibold text-slate-800">{row.bank_account_holder_name}</p></div>
                <div><span className="text-slate-500">Nominal</span><p className="text-base font-extrabold text-slate-900">{formatRupiah(Number(row.amount))}</p></div>
              </div>
              {row.rejection_reason && <p className="text-xs text-rose-700">Alasan penolakan: {row.rejection_reason}</p>}
              {row.payout_provider_ref && <p className="text-xs text-slate-500">Referensi transfer: {row.payout_provider_ref}</p>}
              {row.payout_status === 'requested' && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void process(row, 'processing')} disabled={actingId !== null} className="rounded-lg bg-violet-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{actingId === row.id ? 'Memproses…' : 'Mulai Proses'}</button>
                  <div className="flex min-w-[220px] flex-1 gap-2"><input value={reasons[row.id] || ''} onChange={(e) => setReasons((v) => ({ ...v, [row.id]: e.target.value }))} placeholder="Alasan jika ditolak" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-2 text-xs" /><button type="button" onClick={() => void process(row, 'rejected')} disabled={actingId !== null} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Tolak</button></div>
                </div>
              )}
              {row.payout_status === 'processing' && (
                <div className="flex flex-wrap gap-2"><input value={references[row.id] || ''} onChange={(e) => setReferences((v) => ({ ...v, [row.id]: e.target.value }))} placeholder="Referensi transfer (wajib)" className="min-w-[220px] flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs" /><button type="button" onClick={() => void process(row, 'paid')} disabled={actingId !== null} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{actingId === row.id ? 'Memproses…' : 'Konfirmasi Sudah Ditransfer'}</button><button type="button" onClick={() => void process(row, 'rejected')} disabled={actingId !== null || (reasons[row.id] || '').trim().length < 5} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Tolak & Lepas Saldo</button></div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};

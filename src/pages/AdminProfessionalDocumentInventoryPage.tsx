import React, { useCallback, useState } from 'react';
import { ArrowLeft, RefreshCw, ShieldCheck, FileWarning, FileText, AlertCircle, CheckCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';

interface Candidate {
  path: string;
  size: number | null;
  created_at: string | null;
  updated_at: string | null;
}
interface InventoryResult {
  ok: boolean;
  bucket: string;
  read_only: boolean;
  deletion_performed: boolean;
  complete: boolean;
  scanned_objects: number;
  scanned_application_rows: number;
  orphan_candidate_count: number;
  orphan_candidates: Candidate[];
  message: string;
}
interface Props { onNavigate: (path: AppRoute) => void; }

const formatBytes = (value: number | null) => {
  if (value === null) return 'Ukuran tidak tersedia';
  if (value < 1024) return value + ' B';
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB';
  return (value / (1024 * 1024)).toFixed(1) + ' MB';
};
const formatDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : 'Tidak tersedia';

export const AdminProfessionalDocumentInventoryPage: React.FC<Props> = ({ onNavigate }) => {
  const { user, role, adminAccess, accountStatus, isAuthLoading } = useAuth();
  const [result, setResult] = useState<InventoryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isSuperAdmin = adminAccess?.isSuperAdmin === true && accountStatus === 'active';
  const runInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('professional-document-inventory', {
        body: { action: 'scan' },
      });
      if (invokeError) throw invokeError;
      if (!data?.ok) throw new Error(data?.error || 'Inventaris belum dapat dijalankan.');
      setResult(data as InventoryResult);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Inventaris gagal dimuat. Coba kembali.');
    } finally {
      setLoading(false);
    }
  }, []);

  if (isAuthLoading) {
    return <div className="mx-auto flex min-h-[50vh] max-w-4xl items-center justify-center px-4 text-sm text-slate-500">Memeriksa akses...</div>;
  }
  if (!user || role !== 'admin' || !isSuperAdmin) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <button onClick={() => onNavigate('/admin')} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-violet-700"><ArrowLeft size={17} /> Kembali ke Admin</button>
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
          <ShieldCheck className="mb-2" size={24} />
          <h1 className="text-lg font-bold">Akses Super Admin diperlukan</h1>
          <p className="mt-1 text-sm">Halaman inventaris dokumen hanya tersedia untuk Super Admin.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-5 pb-24">
      <button onClick={() => onNavigate('/admin')} className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-violet-700">
        <ArrowLeft size={18} /> Kembali ke Dashboard Admin
      </button>
      <header className="mb-5">
        <div className="mb-2 flex items-center gap-2 text-violet-700"><ShieldCheck size={20} /><span className="text-xs font-bold uppercase tracking-wide">Khusus Super Admin</span></div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Inventaris Dokumen Profesional</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Memeriksa file pada penyimpanan privat dan mencocokkannya dengan referensi dokumen pengajuan.</p>
      </header>

      <section className="mb-5 rounded-2xl border border-sky-200 bg-sky-50 p-4">
        <div className="flex items-start gap-3">
          <FileWarning className="mt-0.5 shrink-0 text-sky-700" size={21} />
          <div>
            <h2 className="font-bold text-sky-950">Pemeriksaan hanya-baca</h2>
            <p className="mt-1 text-sm leading-6 text-sky-900">Hasil pemindaian hanya berupa kandidat file tanpa referensi. Tidak ada dokumen yang dihapus, dipindahkan, atau dibuka dari halaman ini. Setiap kandidat harus diperiksa ulang sebelum tindakan lanjutan.</p>
          </div>
        </div>
      </section>

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bucket privat</p>
          <p className="mt-1 break-all text-sm font-bold text-slate-900">professional-service-documents</p>
        </div>
        <button onClick={runInventory} disabled={loading} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60">
          <RefreshCw size={17} className={loading ? 'animate-spin' : ''} /> {loading ? 'Memindai...' : 'Jalankan pemindaian'}
        </button>
      </div>

      {error && <div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 shrink-0" size={18} /><span>{error}</span></div>}

      {result && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Objek dipindai</p><p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{result.scanned_objects.toLocaleString('id-ID')}</p></div>
            <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Pengajuan diperiksa</p><p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{result.scanned_application_rows.toLocaleString('id-ID')}</p></div>
            <div className="col-span-2 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:col-span-1"><p className="text-xs text-amber-800">Kandidat tanpa referensi</p><p className="mt-1 text-2xl font-extrabold tabular-nums text-amber-950">{result.orphan_candidate_count.toLocaleString('id-ID')}</p></div>
          </div>

          <div className={`mb-4 flex items-start gap-2 rounded-xl border p-4 text-sm ${result.complete ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            {result.complete ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : <AlertCircle size={18} className="mt-0.5 shrink-0" />}
            <div><p className="font-bold">{result.complete ? 'Pemindaian selesai' : 'Hasil pemindaian parsial'}</p><p className="mt-1 leading-6">{result.message}</p></div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3"><h2 className="font-bold text-slate-900">Kandidat file untuk ditinjau</h2><p className="mt-0.5 text-xs text-slate-500">Daftar ini bukan perintah penghapusan.</p></div>
            {result.orphan_candidates.length === 0 ? (
              <div className="px-4 py-10 text-center"><FileText className="mx-auto mb-2 text-slate-400" size={28} /><p className="text-sm font-semibold text-slate-700">Tidak ada kandidat pada hasil pemindaian ini.</p></div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {result.orphan_candidates.map((item) => (
                  <li key={item.path} className="px-4 py-3">
                    <p className="break-all text-sm font-semibold text-slate-900">{item.path}</p>
                    <p className="mt-1 text-xs text-slate-500">{formatBytes(item.size)} · Diperbarui: {formatDate(item.updated_at || item.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="mt-3 text-xs leading-5 text-slate-500">Hasil adalah snapshot saat pemindaian. Referensi dapat berubah setelahnya; jangan menghapus file hanya berdasarkan laporan ini.</p>
        </>
      )}

      {!result && !error && !loading && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
          <FileText className="mx-auto mb-2 text-slate-400" size={28} />
          <p className="text-sm font-semibold text-slate-700">Belum ada hasil pemeriksaan</p>
          <p className="mt-1 text-xs text-slate-500">Jalankan pemindaian untuk melihat inventaris dokumen.</p>
        </div>
      )}
    </main>
  );
};

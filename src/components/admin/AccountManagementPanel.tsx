import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardCheck, Loader2, RefreshCw, Search, ShieldAlert, Trash2, UserCheck, UserX } from 'lucide-react';
import { supabase } from '../../lib/supabase';

type ManagedRole = 'customer' | 'talent';
type AccountStatus = 'pending_verification' | 'active' | 'suspended' | 'banned';
interface ManagedAccount {
  id: string;
  email: string;
  full_name: string | null;
  phone_number: string | null;
  role: ManagedRole;
  account_status: AccountStatus;
  created_at: string;
}
interface PreflightCheck {
  key: string;
  label: string;
  count: number;
  blocker: boolean;
  manualReview?: boolean;
}
interface AccountPreflight {
  status: 'blocked' | 'manual_review_required' | 'eligible';
  blockers: number;
  manualReviews: number;
  checks: PreflightCheck[];
  permanentDeletionEnabled: boolean;
  note: string;
}

const statusLabels: Record<AccountStatus, string> = {
  pending_verification: 'Menunggu verifikasi',
  active: 'Aktif',
  suspended: 'Dinonaktifkan',
  banned: 'Diblokir',
};

export const AccountManagementPanel: React.FC = () => {
  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [page, setPage] = useState(1);
  const [totalAccounts, setTotalAccounts] = useState(0);
  const pageSize = 50;
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preflightId, setPreflightId] = useState<string | null>(null);
  const [preflightResults, setPreflightResults] = useState<Record<string, AccountPreflight>>({});
  const [error, setError] = useState<string | null>(null);
  const [singleDeleteId, setSingleDeleteId] = useState<string | null>(null);
  const [singleDeleteConfirmId, setSingleDeleteConfirmId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const loadRequestIdRef = useRef(0);

  const load = useCallback(async (targetPage = 1) => {
    const requestId = ++loadRequestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('account-management', {
        body: { action: 'list', page: targetPage },
      });
      if (invokeError) throw invokeError;
      if (!data?.success || !Array.isArray(data.accounts) || !data.pagination) throw new Error(data?.error || 'Daftar akun tidak dapat dimuat.');
      if (requestId !== loadRequestIdRef.current) return;
      setAccounts(data.accounts as ManagedAccount[]);
      setPage(data.pagination.page);
      setTotalAccounts(data.pagination.total);
    } catch (err: any) {
      if (requestId !== loadRequestIdRef.current) return;
      setError(err?.message || 'Gagal memuat daftar akun.');
    } finally {
      if (requestId === loadRequestIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filteredAccounts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return accounts;
    return accounts.filter((account) =>
      [account.full_name, account.email, account.phone_number, account.role, account.account_status]
        .some((value) => String(value || '').toLowerCase().includes(term)),
    );
  }, [accounts, search]);

  const runPreflight = async (account: ManagedAccount) => {
    setPreflightId(account.id);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('account-management', {
        body: { action: 'preflight', userId: account.id },
      });
      if (invokeError) throw invokeError;
      if (!data?.success || !data.preflight) throw new Error(data?.error || 'Pemeriksaan kelayakan gagal.');
      setPreflightResults((current) => ({ ...current, [account.id]: data.preflight as AccountPreflight }));
    } catch (err: any) {
      setError(err?.message || 'Pemeriksaan tidak lengkap. Jangan proses penghapusan akun.');
      setPreflightResults((current) => {
        const next = { ...current };
        delete next[account.id];
        return next;
      });
    } finally {
      setPreflightId(null);
    }
  };

  const beginSingleDelete = (account: ManagedAccount) => {
    const preflight = preflightResults[account.id];
    if (!preflight || preflight.permanentDeletionEnabled !== true || preflight.blockers > 0 || preflight.manualReviews > 0) {
      setError('Penghapusan permanen saat ini dinonaktifkan. Selesaikan seluruh kewajiban dan tinjauan manual terlebih dahulu.');
      return;
    }
    setError(null);
    setSingleDeleteConfirmId(account.id);
  };

  const deleteOneAccount = async (account: ManagedAccount) => {
    const preflight = preflightResults[account.id];
    if (!preflight || preflight.permanentDeletionEnabled !== true || preflight.blockers > 0 || preflight.manualReviews > 0 || singleDeleteConfirmId !== account.id) {
      setError('Penghapusan permanen belum diizinkan. Periksa kembali kelayakan akun dan status pengaman penghapusan.');
      return;
    }
    const confirmation = `HAPUS ${account.email}`;

    setSingleDeleteId(account.id);
    setError(null);
    setMessage(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('account-management', {
        body: { action: 'delete_one', userId: account.id, confirmation },
      });
      if (invokeError) throw invokeError;
      if (!data?.success) throw new Error(data?.error || 'Penghapusan akun gagal.');
      setMessage(data.message || `Akun ${account.email} berhasil dihapus.`);
      setSingleDeleteConfirmId(null);
      setPreflightResults((current) => {
        const next = { ...current };
        delete next[account.id];
        return next;
      });
      await load(page);
    } catch (err: any) {
      setError(err?.message || 'Penghapusan akun gagal. Periksa status proses sebelum mencoba kembali.');
    } finally {
      setSingleDeleteId(null);
    }
  };

  const changeStatus = async (account: ManagedAccount, nextStatus: 'active' | 'suspended') => {
    const actionLabel = nextStatus === 'suspended' ? 'menonaktifkan' : 'mengaktifkan kembali';
    const reason = window.prompt(`Alasan ${actionLabel} akun ${account.email}:`)?.trim();
    if (!reason) return;
    const confirmed = window.confirm(
      `Yakin ${actionLabel} akun ${account.email}? Login baru dan perpanjangan sesi akan diblokir. Access token yang sudah terbit tetap berlaku sampai kedaluwarsa. Tindakan ini akan dicatat di audit log.`,
    );
    if (!confirmed) return;

    setBusyId(account.id);
    setError(null);
    setMessage(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('account-management', {
        body: { action: 'set_status', userId: account.id, status: nextStatus, reason },
      });
      if (invokeError) throw invokeError;
      if (!data?.success) throw new Error(data?.error || 'Status akun gagal diperbarui.');
      setMessage(data.message || 'Status akun berhasil diperbarui.');
      setPreflightResults((current) => {
        const next = { ...current };
        delete next[account.id];
        return next;
      });
      await load();
    } catch (err: any) {
      const actionError = err?.message || 'Gagal memperbarui status akun.';
      await load();
      setError(actionError);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#6819C8]" />
          <div>
            <h3 className="text-sm font-black text-slate-900">Manajemen Akun Member & Talent</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Menu ini hanya tersedia untuk Super Admin. Hapus akun akan menonaktifkan login, menghapus data identitas pribadi dan dokumen, serta menyembunyikan profil. Riwayat transaksi dan audit tetap dipertahankan.
            </p>
          </div>
        </div>
      </div>

      {error && <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
      {message && <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><CheckCircle2 className="h-4 w-4 shrink-0" />{message}</div>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama, email, telepon, role..." className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100" />
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center justify-center gap-2 min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Muat ulang
        </button>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>{totalAccounts === 0 ? 'Belum ada akun' : `Menampilkan ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, totalAccounts)} dari ${totalAccounts} akun`}</span>
        <span>Member & Talent</span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat akun...</div>
      ) : filteredAccounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">Tidak ada akun yang cocok dengan pencarian.</div>
      ) : (
        <div className="space-y-2">
          {filteredAccounts.map((account) => {
            const preflight = preflightResults[account.id];
            return (
              <article key={account.id} className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="truncate text-sm font-bold text-slate-900">{account.full_name || 'Tanpa nama'}</h4>
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase text-slate-600">{account.role}</span>
                      <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${account.account_status === 'active' ? 'bg-emerald-50 text-emerald-700' : account.account_status === 'suspended' || account.account_status === 'banned' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{statusLabels[account.account_status]}</span>
                    </div>
                    <p className="mt-1 break-all text-xs text-slate-600">{account.email}</p>
                    {account.phone_number && <p className="mt-0.5 text-xs text-slate-500">{account.phone_number}</p>}
                    <p className="mt-0.5 text-[11px] text-slate-400">Bergabung {new Date(account.created_at).toLocaleDateString('id-ID')}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button onClick={() => void runPreflight(account)} disabled={preflightId !== null || busyId !== null} className="inline-flex items-center gap-1.5 min-h-11 rounded-xl bg-purple-50 px-3 py-2 text-[11px] font-bold text-purple-700 disabled:opacity-50">
                      {preflightId === account.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ClipboardCheck className="h-3.5 w-3.5" />} Periksa kelayakan
                    </button>
                    {account.account_status === 'active' || account.account_status === 'pending_verification' ? (
                      <button onClick={() => void changeStatus(account, 'suspended')} disabled={busyId !== null} className="inline-flex items-center gap-1.5 min-h-11 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700 disabled:opacity-50">
                        {busyId === account.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserX className="h-3.5 w-3.5" />} Nonaktifkan
                      </button>
                    ) : account.account_status === 'suspended' ? (
                      <button onClick={() => void changeStatus(account, 'active')} disabled={busyId !== null} className="inline-flex items-center gap-1.5 min-h-11 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-700 disabled:opacity-50">
                        {busyId === account.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserCheck className="h-3.5 w-3.5" />} Aktifkan
                      </button>
                    ) : null}
                  </div>
                </div>

                {preflight && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h5 className="text-xs font-black text-slate-900">Hasil pemeriksaan kelayakan</h5>
                      <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${preflight.blockers > 0 ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                        {preflight.blockers > 0 ? `${preflight.blockers} penghalang` : preflight.permanentDeletionEnabled ? 'Siap dihapus' : 'Perlu tinjauan manual'}
                      </span>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {preflight.checks.map((check) => (
                        <div key={check.key} className="flex items-start justify-between gap-3 rounded-lg bg-white px-3 py-2">
                          <span className="text-[11px] text-slate-600">{check.label}</span>
                          <strong className={`shrink-0 text-xs tabular-nums ${check.blocker ? 'text-rose-700' : check.manualReview && check.count > 0 ? 'text-amber-700' : 'text-slate-700'}`}>{check.count}</strong>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 text-[11px] leading-relaxed text-slate-600">{preflight.note}</p>
                    {preflight.permanentDeletionEnabled !== true || preflight.blockers > 0 || preflight.manualReviews > 0 ? (
                      <p className="mt-2 text-[11px] font-bold text-rose-700">Penghapusan permanen dinonaktifkan. {preflight.blockers > 0 ? `${preflight.blockers} kewajiban/penghalang masih ditemukan. ` : ''}{preflight.manualReviews > 0 ? `${preflight.manualReviews} catatan memerlukan tinjauan manual. ` : ''}Jangan hapus akun sampai proses retensi, kewajiban, dan audit dinyatakan aman.</p>
                    ) : (
                      <div className="mt-3 rounded-xl border border-rose-200 bg-white p-3">
                        <p className="text-[11px] leading-relaxed text-slate-700">Akun dan data terkait hanya dapat dihapus jika pemeriksaan memastikan tidak ada booking, transaksi, saldo, refund, sengketa, dokumen identitas, atau catatan audit yang wajib dipertahankan. Penghapusan dilakukan satu akun per tindakan.</p>
                        {singleDeleteConfirmId !== account.id ? (
                          <button onClick={() => beginSingleDelete(account)} disabled={singleDeleteId !== null || busyId !== null} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">
                            <Trash2 className="h-4 w-4" /> Hapus akun & data pribadi
                          </button>
                        ) : (
                          <div className="mt-3 space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
                            <p className="text-[11px] font-bold text-rose-900">Hapus akun {account.email} secara permanen dari aplikasi? Pemeriksaan server akan dijalankan ulang sebelum penghapusan.</p>
                            {preflight.manualReviews > 0 && <p className="text-[11px] text-amber-800">Ada {preflight.manualReviews} catatan yang perlu ditinjau. Pastikan akun ini memang data percobaan sebelum melanjutkan.</p>}
                            <button onClick={() => void deleteOneAccount(account)} disabled={singleDeleteId !== null || busyId !== null } className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40">
                              {singleDeleteId === account.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                              {singleDeleteId === account.id ? 'Menghapus akun…' : 'Konfirmasi hapus akun'}
                            </button>
                            <button onClick={() => setSingleDeleteConfirmId(null)} disabled={singleDeleteId !== null} className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600">Batal</button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">Halaman {page} dari {Math.max(1, Math.ceil(totalAccounts / pageSize))}. Pencarian berlaku pada halaman yang sedang dibuka.</p>
        <div className="flex gap-2">
          <button onClick={() => void load(page - 1)} disabled={loading || page <= 1} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">Sebelumnya</button>
          <button onClick={() => void load(page + 1)} disabled={loading || page >= Math.ceil(totalAccounts / pageSize)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">Berikutnya</button>
        </div>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
        <strong>Penghapusan akun Customer dan Talent.</strong> Data pribadi dihapus/dianonimkan, sementara riwayat booking, pembayaran, refund, payout, dan audit tetap dipertahankan.
      </div>
    </section>
  );
};

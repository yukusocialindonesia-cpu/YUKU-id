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
  status: 'blocked' | 'manual_review_required';
  blockers: number;
  manualReviews: number;
  checks: PreflightCheck[];
  permanentDeletionEnabled: false;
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
  const [bulkAudit, setBulkAudit] = useState<any | null>(null);
  const [bulkAuditLoading, setBulkAuditLoading] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState('');
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);
  const [singleDeleteId, setSingleDeleteId] = useState<string | null>(null);
  const [singleDeleteConfirmId, setSingleDeleteConfirmId] = useState<string | null>(null);
  const [statusConfirm, setStatusConfirm] = useState<{ account: ManagedAccount; nextStatus: 'active' | 'suspended' } | null>(null);
  const [statusReason, setStatusReason] = useState('');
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
    if (!preflight || preflight.blockers > 0) {
      setError('Periksa kelayakan akun terlebih dahulu. Akun dengan kewajiban terbuka tidak dapat dihapus.');
      return;
    }
    setError(null);
    setSingleDeleteConfirmId(account.id);
  };

  const deleteOneAccount = async (account: ManagedAccount) => {
    const preflight = preflightResults[account.id];
    if (!preflight || preflight.blockers > 0 || singleDeleteConfirmId !== account.id) {
      setError('Periksa kelayakan akun dan buka konfirmasi penghapusan terlebih dahulu.');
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

  const runBulkAudit = async () => {
    setBulkAuditLoading(true);
    setBulkDeleteConfirm('');
    setError(null);
    setMessage(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('account-management', {
        body: { action: 'bulk_preflight' },
      });
      if (invokeError) throw invokeError;
      if (!data?.success || !data.summary) throw new Error(data?.error || 'Audit pembersihan massal gagal.');
      setBulkAudit(data.summary);
    } catch (err: any) {
      setBulkAudit(null);
      setError(err?.message || 'Audit pembersihan massal gagal. Tidak ada data yang diubah.');
    } finally {
      setBulkAuditLoading(false);
    }
  };

  const runBulkDelete = async () => {
    if (bulkDeleteConfirm !== 'HAPUS SEMUA MEMBER & TALENT') return;
    setBulkDeleteLoading(true);
    setError(null);
    setMessage(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('account-management', {
        body: { action: 'bulk_delete', confirmation: bulkDeleteConfirm, expectedUserIds: bulkAudit?.targetIds || [] },
      });
      if (invokeError) throw invokeError;
      if (!data?.success) throw new Error(data?.error || 'Pembersihan akun gagal.');
      setMessage(data.message || `Berhasil menghapus ${Number(data.deleted_accounts || 0)} akun percobaan.`);
      setBulkAudit(null);
      setBulkDeleteConfirm('');
      setPreflightResults({});
      await load(1);
    } catch (err: any) {
      setError(err?.message || 'Pembersihan gagal. Periksa status proses sebelum mencoba kembali.');
    } finally {
      setBulkDeleteLoading(false);
    }
  };

  const changeStatus = (account: ManagedAccount, nextStatus: 'active' | 'suspended') => {
    setError(null);
    setStatusReason('');
    setStatusConfirm({ account, nextStatus });
  };

  const confirmStatusChange = async () => {
    if (!statusConfirm) return;
    const { account, nextStatus } = statusConfirm;
    const reason = statusReason.trim();
    if (reason.length < 5) {
      setError('Alasan wajib diisi minimal 5 karakter.');
      return;
    }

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
      setStatusConfirm(null);
      setStatusReason('');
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
      <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-4">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-violet-700" />
          <div>
            <h3 className="text-sm font-black text-violet-950">Manajemen Akun Member & Talent</h3>
            <p className="mt-1 text-xs leading-relaxed text-violet-900">
              Menu ini hanya tersedia untuk Super Admin. Menonaktifkan akun memblokir login baru dan perpanjangan sesi; sesi yang sedang aktif berakhir saat access token kedaluwarsa. Talent tidak lagi tampil di katalog. Riwayat transaksi tidak dihapus.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-black text-rose-950">Audit pembersihan semua Member & Talent</h3>
            <p className="mt-1 text-xs leading-relaxed text-rose-900">Periksa jumlah akun dan relasi data yang terhubung langsung ke akun Member/Talent. Audit ini hanya membaca data dan tidak menghapus akun.</p>
          </div>
          <button onClick={() => void runBulkAudit()} disabled={bulkAuditLoading || loading || busyId !== null} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
            {bulkAuditLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />} Audit semua akun
          </button>
        </div>
        {bulkAudit && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Member', bulkAudit.customers],
              ['Talent', bulkAudit.talents],
              ['Admin dipertahankan', bulkAudit.admins],
              ['Booking akun target', bulkAudit.bookings],
              ['Booking selesai', bulkAudit.completedBookings],
              ['Pembayaran akun target', bulkAudit.payments],
              ['Pembayaran sudah diteruskan', bulkAudit.releasedPayments],
              ['Payout Talent', bulkAudit.payouts],
              ['Payout belum final', bulkAudit.openPayouts],
              ['Payout selesai terkonfirmasi', bulkAudit.completedPayouts],
              ['Entri ledger penghasilan', bulkAudit.payoutAllocations],
              ['Refund akun target', bulkAudit.refunds],
              ['Profil Member', bulkAudit.customerProfiles],
              ['Media Talent', bulkAudit.talentMedia],
              ['File Storage akun target', bulkAudit.storageFiles],
              ['Finalisasi login tertunda', bulkAudit.pendingAuthCount],
              ['Identitas/KTP', bulkAudit.identities],
              ['Laporan akun target', bulkAudit.reports],
              ['Referral akun target', bulkAudit.referrals],
              ['Bukti QRIS akun target', bulkAudit.qrisSubmissions],
              ['QRIS disetujui', bulkAudit.approvedQris],
              ['Penghasilan siap dicairkan', bulkAudit.availableEarnings],
              ['Penghasilan dibayar sebagian', bulkAudit.partiallyPaidEarnings],
              ['Penghasilan lunas', bulkAudit.fullyPaidEarnings],
              ['Bisnis milik akun target', bulkAudit.merchantBusinesses],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-rose-100 bg-white p-3">
                <p className="text-[10px] text-slate-500">{label}</p>
                <p className="mt-1 text-lg font-black tabular-nums text-slate-900">{Number(value || 0).toLocaleString('id-ID')}</p>
              </div>
            ))}
          </div>
        )}
        {bulkAudit?.financialBlockers && (
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
            <p className="text-xs font-black text-amber-950">Catatan transaksi percobaan terdeteksi</p>
            <p className="mt-1 text-[11px] leading-relaxed text-amber-900">Sistem menemukan transaksi selesai, pembayaran diteruskan, QRIS disetujui, dan riwayat payout. Karena Anda telah mengonfirmasi seluruhnya data percobaan, catatan terkait akan ikut dibersihkan setelah frasa konfirmasi dimasukkan.</p>
          </div>
        )}
        {bulkAudit && (
          <div className="mt-4 rounded-xl border border-rose-300 bg-white p-3">
            <p className="text-xs font-black text-rose-950">Penghapusan permanen seluruh akun percobaan</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-700">Aksi ini menghapus semua akun Member dan Talent saat ini, login Auth, profil, booking, transaksi percobaan, referral, notifikasi, dokumen KTP, foto, media Talent, serta bukti QRIS milik akun target. Akun Admin/Super Admin, admin audit log, pengaturan aplikasi, banner, promosi, dan struktur database dipertahankan.</p>
            <p className="mt-2 text-[11px] font-semibold text-rose-800">Tindakan tidak dapat dibatalkan. Pastikan seluruh data yang tampil di atas memang data testing.</p>
            <label className="mt-3 block text-[11px] font-bold text-slate-700">Ketik persis: HAPUS SEMUA MEMBER & TALENT</label>
            <input
              value={bulkDeleteConfirm}
              onChange={(event) => setBulkDeleteConfirm(event.target.value)}
              placeholder="Ketik frasa konfirmasi"
              autoComplete="off"
              className="mt-1 min-h-11 w-full rounded-xl border border-rose-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
            <button
              onClick={() => void runBulkDelete()}
              disabled={bulkDeleteConfirm !== 'HAPUS SEMUA MEMBER & TALENT' || bulkDeleteLoading || bulkAuditLoading || loading}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {bulkDeleteLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />}
              {bulkDeleteLoading ? 'Memproses penghapusan…' : 'Hapus permanen semua Member & Talent'}
            </button>
          </div>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-rose-900">Penghapusan hanya tersedia setelah audit ditampilkan dan frasa konfirmasi diketik tepat. Semua akun target dipilih ulang oleh backend; akun Admin/Super Admin tidak termasuk.</p>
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

                {statusConfirm?.account.id === account.id && (
                  <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50 p-3">
                    <p className="text-xs font-black text-violet-950">
                      {statusConfirm.nextStatus === 'suspended' ? 'Konfirmasi nonaktifkan akun' : 'Konfirmasi aktifkan akun'}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-violet-900">
                      {statusConfirm.nextStatus === 'suspended'
                        ? 'Akun tidak dapat login kembali. Talent juga tidak tampil di katalog.'
                        : 'Akun dapat login kembali sesuai status verifikasinya.'}
                      {' '}Tindakan dicatat dalam audit log.
                    </p>
                    <label className="mt-3 block text-[11px] font-bold text-slate-700">Alasan perubahan status</label>
                    <textarea
                      value={statusReason}
                      onChange={(event) => setStatusReason(event.target.value)}
                      rows={2}
                      maxLength={500}
                      placeholder="Tulis alasan minimal 5 karakter"
                      className="mt-1 min-h-20 w-full rounded-xl border border-violet-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                    />
                    <button
                      onClick={() => void confirmStatusChange()}
                      disabled={busyId !== null || statusReason.trim().length < 5}
                      className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-2.5 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {busyId === account.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      {busyId === account.id ? 'Menyimpan…' : 'Ya, konfirmasi perubahan'}
                    </button>
                    <button
                      onClick={() => { setStatusConfirm(null); setStatusReason(''); }}
                      disabled={busyId !== null}
                      className="mt-2 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600"
                    >Batal</button>
                  </div>
                )}

                {preflight && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h5 className="text-xs font-black text-slate-900">Hasil pemeriksaan kelayakan</h5>
                      <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${preflight.blockers > 0 ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                        {preflight.blockers > 0 ? `${preflight.blockers} penghalang` : 'Perlu tinjauan manual'}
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
                    {preflight.blockers > 0 ? (
                      <p className="mt-2 text-[11px] font-bold text-rose-700">Akun belum dapat dihapus karena masih memiliki kewajiban atau proses terbuka.</p>
                    ) : (
                      <div className="mt-3 rounded-xl border border-rose-200 bg-white p-3">
                        <p className="text-[11px] leading-relaxed text-slate-700">Hapus hanya akun ini beserta login, profil, file milik akun, dan data terkait. Akun lain tidak terpengaruh. Riwayat audit Admin tetap disimpan.</p>
                        {singleDeleteConfirmId !== account.id ? (
                          <button onClick={() => beginSingleDelete(account)} disabled={singleDeleteId !== null || busyId !== null || bulkDeleteLoading} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">
                            <Trash2 className="h-4 w-4" /> Hapus akun ini
                          </button>
                        ) : (
                          <div className="mt-3 space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
                            <p className="text-[11px] font-bold text-rose-900">Penghapusan permanen hanya untuk akun {account.email}. Akun lain dan riwayat audit Admin tetap dipertahankan.</p>
                            {preflight.manualReviews > 0 && <p className="text-[11px] text-amber-800">Ada {preflight.manualReviews} catatan yang perlu ditinjau. Pastikan akun ini memang data percobaan sebelum melanjutkan.</p>}
                            <button onClick={() => void deleteOneAccount(account)} disabled={singleDeleteId !== null || busyId !== null || bulkDeleteLoading} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40">
                              {singleDeleteId === account.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                              {singleDeleteId === account.id ? 'Menghapus akun…' : 'Konfirmasi hapus akun ini'}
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
        <strong>Penghapusan akun satu per satu.</strong> Periksa kelayakan setiap akun terlebih dahulu. Akun dengan kewajiban terbuka diblokir; riwayat audit Admin tetap dipertahankan.
      </div>
    </section>
  );
};

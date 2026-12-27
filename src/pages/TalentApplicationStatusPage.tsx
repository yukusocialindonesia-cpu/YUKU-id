import React from 'react';
import '../styles/professional-application-android.css';
import { Clock, ShieldCheck, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';

interface TalentApplicationStatusPageProps {
  onNavigate: (path: AppRoute) => void;
}

export const TalentApplicationStatusPage: React.FC<TalentApplicationStatusPageProps> = ({ onNavigate }) => {
  const { user, accessSnapshot, signOut, isAuthLoading } = useAuth();
  const status = accessSnapshot?.capabilities.talent?.status;

  if (isAuthLoading) {
    return <main className="yuku-talent-application-status min-h-[60vh] flex items-center justify-center text-sm text-slate-500">Memeriksa status pengajuan...</main>;
  }

  if (!user) {
    return <main className="yuku-talent-application-status max-w-lg mx-auto px-4 py-16 text-center"><h1 className="text-xl font-bold text-slate-900">Silakan masuk kembali</h1><p className="mt-2 text-sm text-slate-600">Login dengan akun yang digunakan untuk mendaftar sebagai Talent.</p><button onClick={() => onNavigate('/login')} className="mt-6 rounded-xl bg-[#6819C8] px-5 py-3 text-sm font-bold text-white">Masuk</button></main>;
  }

  if (status === 'approved') {
    return <main className="yuku-talent-application-status max-w-lg mx-auto px-4 py-16 text-center"><ShieldCheck className="mx-auto h-12 w-12 text-emerald-600"/><h1 className="mt-4 text-2xl font-bold text-slate-900">Pengajuan disetujui</h1><p className="mt-2 text-sm text-slate-600">Akun Talent Anda sudah aktif. Silakan buka dashboard Talent.</p><button onClick={() => onNavigate('/dashboard-talent')} className="mt-6 rounded-xl bg-[#6819C8] px-5 py-3 text-sm font-bold text-white">Buka Dashboard Talent</button></main>;
  }

  if (status !== 'pending_review') {
    return <main className="yuku-talent-application-status max-w-lg mx-auto px-4 py-16 text-center"><h1 className="text-xl font-bold text-slate-900">Status pengajuan tidak ditemukan</h1><p className="mt-2 text-sm text-slate-600">Silakan lanjutkan pendaftaran Talent atau hubungi bantuan YUKU.</p><button onClick={() => onNavigate('/daftar-talent')} className="mt-6 rounded-xl bg-[#6819C8] px-5 py-3 text-sm font-bold text-white">Daftar Talent</button></main>;
  }

  return (
    <main className="yuku-talent-application-status mx-auto w-full min-w-0 max-w-lg px-4 py-6 sm:py-16">
      <section className="rounded-3xl border border-purple-100 bg-white p-4 sm:p-6 text-center shadow-sm sm:p-8">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#6819C8] text-white"><Clock className="h-8 w-8"/></div>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-[#6819C8]">Pendaftaran Talent</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Pengajuan sedang ditinjau</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Data dan dokumen Anda sudah masuk ke YUKU. Tim Admin sedang memeriksa pengajuan. Profil Talent belum ditampilkan di katalog sampai disetujui.</p>
        <div className="mt-6 rounded-2xl bg-[#F4F4F6] p-4 text-left"><p className="text-sm font-semibold text-[#24212A]">Status saat ini</p><p className="mt-1 text-sm text-[#6819C8]">Menunggu pemeriksaan Admin</p></div>
        <p className="mt-5 text-xs text-slate-500">Gunakan akun ini untuk masuk kembali dan memeriksa status pengajuan.</p>
        <div className="mt-6 flex flex-col gap-2">
          <button onClick={() => onNavigate('/')} className="rounded-xl bg-[#6819C8] px-5 py-3 text-sm font-bold text-white">Kembali ke Beranda</button>
          <button onClick={() => void signOut()} className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-slate-500"><LogOut className="h-4 w-4"/>Keluar</button>
        </div>
      </section>
    </main>
  );
};

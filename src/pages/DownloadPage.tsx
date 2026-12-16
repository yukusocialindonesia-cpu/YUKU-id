import React from 'react';
import { Download, Smartphone, Apple, ShieldCheck, MonitorDown } from 'lucide-react';

const ANDROID_APK_URL = 'https://github.com/yukusocialindonesia-cpu/YUKU-id/releases/latest/download/YUKU-Android.apk';
const APP_STORE_URL = '';

export const DownloadPage: React.FC = () => {
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isAndroid = /Android/i.test(navigator.userAgent);

  return (
    <section className="min-h-[70vh] bg-[#F7F7F8] px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-4xl">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-purple-100 px-3 py-1.5 text-xs font-bold text-[#53169D]"><Download className="h-4 w-4" /> APLIKASI RESMI YUKU</span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#28133D] sm:text-4xl">Download YUKU</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">Pasang aplikasi YUKU untuk pengalaman yang lebih praktis. Pilih sesuai perangkat Anda.</p>
        </div>
        <div className="mt-9 grid gap-4 md:grid-cols-2">
          <article className={`rounded-3xl border bg-white p-6 shadow-sm ${isAndroid ? 'border-[#6C1DC9] ring-2 ring-[#6C1DC9]/10' : 'border-slate-200'}`}>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F1E8FC] text-[#6C1DC9]"><Smartphone className="h-6 w-6" /></div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">Android</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Unduh file APK resmi YUKU langsung dari website, lalu buka file untuk memasang aplikasi.</p>
            <a href={ANDROID_APK_URL} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#6C1DC9] px-4 py-3 text-sm font-bold text-white hover:bg-[#53169D]" download>
              <Download className="h-4 w-4" /> Download APK Android
            </a>
            <p className="mt-3 text-xs text-slate-500">Jika browser meminta izin instalasi dari sumber ini, pastikan file berasal dari kanal resmi YUKU.</p>
          </article>
          <article className={`rounded-3xl border bg-white p-6 shadow-sm ${isIOS ? 'border-[#6C1DC9] ring-2 ring-[#6C1DC9]/10' : 'border-slate-200'}`}>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-800"><Apple className="h-6 w-6" /></div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">iPhone & iPad</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Aplikasi iOS akan tersedia melalui App Store setelah proses penerbitan dan persetujuan Apple selesai.</p>
            {APP_STORE_URL ? <a href={APP_STORE_URL} className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white">Download di App Store</a> : <span aria-disabled="true" className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-slate-200 px-4 py-3 text-sm font-bold text-slate-500">Segera tersedia di App Store</span>}
            <p className="mt-3 text-xs text-slate-500">Tidak ada file IPA tidak resmi yang dibagikan melalui website.</p>
          </article>
        </div>
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-purple-100 bg-white p-4 text-sm text-slate-600">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#6C1DC9]" />
          <p>Unduh hanya dari kanal resmi YUKU. Pengguna PC dapat membuka halaman ini di HP atau memindai QR yang akan disediakan pada halaman download versi berikutnya.</p>
        </div>
      </div>
    </section>
  );
};

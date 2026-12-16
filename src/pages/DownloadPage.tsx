import React from 'react';
import { Download, Smartphone, ShieldCheck } from 'lucide-react';

const ANDROID_APK_URL = 'https://github.com/yukusocialindonesia-cpu/YUKU-id/releases/download/android-latest/YUKU-Android.apk';

export const DownloadPage: React.FC = () => {
  const isAndroid = /Android/i.test(navigator.userAgent);

  return (
    <section className="min-h-[70vh] bg-[#F7F7F8] px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-purple-100 px-3 py-1.5 text-xs font-bold text-[#53169D]"><Download className="h-4 w-4" /> APLIKASI RESMI YUKU</span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#28133D] sm:text-4xl">Download YUKU Android</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">Unduh aplikasi YUKU langsung dari website resmi dan pasang di perangkat Android Anda.</p>
        </div>

        <article className={`mx-auto mt-9 max-w-xl rounded-3xl border bg-white p-6 shadow-sm sm:p-8 ${isAndroid ? 'border-[#6C1DC9] ring-2 ring-[#6C1DC9]/10' : 'border-slate-200'}`}>
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F1E8FC] text-[#6C1DC9]"><Smartphone className="h-7 w-7" /></div>
          <h2 className="mt-4 text-xl font-bold text-slate-900">Aplikasi YUKU untuk Android</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Tekan tombol di bawah untuk mengunduh file APK resmi. Setelah selesai, buka file APK dan ikuti petunjuk instalasi Android.</p>
          <a href={ANDROID_APK_URL} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#6C1DC9] px-4 py-3 text-sm font-bold text-white hover:bg-[#53169D]">
            <Download className="h-4 w-4" /> Download APK Android
          </a>
          <p className="mt-3 text-xs leading-5 text-slate-500">Jika Android meminta izin memasang aplikasi dari sumber ini, izinkan hanya jika Anda mengunduh file dari kanal resmi YUKU.</p>
        </article>

        <div className="mx-auto mt-6 flex max-w-xl items-start gap-3 rounded-2xl border border-purple-100 bg-white p-4 text-sm text-slate-600">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#6C1DC9]" />
          <p>Untuk keamanan, unduh APK hanya dari website YUKU atau halaman rilis resmi GitHub YUKU. Halaman ini difokuskan untuk Android.</p>
        </div>
      </div>
    </section>
  );
};

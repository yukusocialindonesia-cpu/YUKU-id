import React from 'react';
import { BrandLogo } from '../components/common/BrandLogo';
import { CheckCircle, Sparkles } from 'lucide-react';
import { AppRoute } from '../types/navigation';
import { CORE_VALUES } from '../utils/businessRules';

interface AboutPageProps {
  onNavigate: (path: AppRoute) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  return (
    <div className="yuku-page-canvas relative isolate w-full min-w-0 overflow-hidden py-5 sm:py-12">
      <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 lg:px-8">
        {/* Hero Header */}
        <div className="mx-auto mb-4 w-full max-w-3xl rounded-3xl border border-white/90 bg-white/90 px-4 py-5 text-center shadow-[0_24px_70px_-38px_rgba(76,29,149,0.35)] backdrop-blur-xl sm:mb-8 sm:px-10 sm:py-9">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-[#6819C8] shadow-sm sm:mb-5">
            <Sparkles className="h-3.5 w-3.5 text-purple-700" />
            <span>Kisah & Visi Kami</span>
          </div>
          <h1 className="mb-3 text-2xl font-black tracking-tight text-[#1E0938] sm:mb-4 sm:text-5xl">
            Tentang YUKU
          </h1>
          <p className="mb-3 text-base font-bold text-purple-900/80 sm:mb-4 sm:text-lg">
            Real Friends. Real Moments.
          </p>
          <p className="mx-auto max-w-2xl text-sm leading-7 text-slate-800 sm:text-base">
            YUKU adalah platform Social Experience & Paid Companionship Marketplace pertama di Indonesia yang menghubungkan individu dengan pendamping aktivitas sosial (Talent) secara bermartabat, aman, dan menyenangkan.
          </p>
        </div>

        {/* Brand Story & Philosophy */}
        <div className="mb-5 grid grid-cols-1 items-stretch gap-3 sm:gap-4 lg:mb-12 lg:grid-cols-12 lg:gap-6">
          <div className="space-y-4 rounded-2xl border border-violet-100/80 bg-white p-4 text-sm leading-7 text-slate-700 shadow-[0_20px_55px_-38px_rgba(76,29,149,0.3)] backdrop-blur-xl sm:p-7 sm:text-base lg:col-span-6">
            <h2 className="text-xl font-black leading-tight tracking-tight text-slate-900 sm:text-2xl">
              Menghadirkan Solusi Kesepian Modern di Tengah Hiruk-Pikuk Kota
            </h2>
            <p>
              Di era serba digital, banyak orang memiliki jadwal padat dan lingkaran pertemanan yang menyempit. Sering kali kita ingin mencoba kafe baru, menonton pertunjukan bioskop favorit, menghadiri resepsi pernikahan teman lama, atau sekadar berdiskusi santai tentang hobi—namun teman dekat sedang sibuk.
            </p>
            <p>
              YUKU hadir untuk menjembatani kebutuhan tersebut. Kami percaya bahwa setiap orang berhak menikmati momen sosial berkualitas tanpa harus merasa canggung atau terkekang oleh komitmen romantis.
            </p>
            <blockquote className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-medium leading-7 text-slate-800 shadow-inner shadow-purple-950/[0.025] sm:p-5">
              “Kami bukan aplikasi perjodohan, dan bukan penyedia layanan seksual. YUKU adalah panggung interaksi sosial sehat di mana waktu dan kebersamaan dihargai secara profesional.”
            </blockquote>
          </div>

          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#1E0938] via-[#321052] to-[#6421A0] p-5 text-white shadow-[0_28px_65px_-24px_rgba(30,9,56,0.55)] ring-1 ring-white/15 sm:rounded-[2rem] sm:p-8 lg:col-span-6">
            <div className="relative z-10 space-y-5 sm:space-y-6">
              <BrandLogo size="lg" showTagline={true} inverted={true} />
              <div className="space-y-4 border-t border-purple-300/30 pt-4 text-sm leading-6 text-purple-100 sm:space-y-5 sm:pt-5">
                <div>
                  <strong className="mb-1 block text-sm font-semibold text-white">Cakupan Wilayah</strong>
                  Seluruh Indonesia (kota-kota besar dan sekitarnya).
                </div>
                <div>
                  <strong className="mb-1 block text-sm font-semibold text-white">Target Pengguna</strong>
                  Semua gender dewasa (usia minimum 18 tahun) sebagai Customer maupun Talent.
                </div>
                <div>
                  <strong className="mb-1 block text-sm font-semibold text-white">Prinsip Ruang</strong>
                  Hanya berlangsung di fasilitas umum atau komunikasi daring aman.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4 Pillars of Values */}
        <section className="mb-8 sm:mb-16" aria-labelledby="about-values-heading">
          <div className="mx-auto mb-5 max-w-2xl text-center sm:mb-8">
            <h2 id="about-values-heading" className="text-2xl font-extrabold text-[#1E0938] sm:text-3xl">
              Pilar Nilai Utama Kami
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
            {CORE_VALUES.map((val) => (
              <article
                key={val.title}
                className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow duration-300 hover:shadow-[0_24px_50px_-28px_rgba(76,29,149,0.38)] sm:p-5"
              >
                <div className="mb-3 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                  <CheckCircle className="h-5 w-5" />
                </div>
                <h3 className="mb-2 text-base font-bold leading-snug text-slate-900">{val.title}</h3>
                <p className="text-sm leading-6 text-slate-700">{val.desc}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Call to action */}
        <section className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm sm:rounded-[2rem] sm:p-10">
          <h2 className="mb-3 text-xl font-extrabold leading-tight text-slate-900 sm:text-3xl">
            Ingin Mengalami Momen Nyata Bersama Teman Baru?
          </h2>
          <p className="mx-auto mb-5 max-w-md text-sm leading-7 text-slate-700 sm:mb-6 sm:text-base">
            Jelajahi berbagai profil Talent terkurasi atau buat akun Customer untuk mulai memesan pendamping aktivitas.
          </p>
          <div className="flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center sm:gap-3">
            <button
              onClick={() => onNavigate('/talent')}
              className="min-h-11 rounded-2xl bg-gradient-to-r from-[#6819C8] to-[#8B5CF6] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-purple-900/15 transition-all hover:-translate-y-0.5 hover:shadow-xl cursor-pointer"
            >
              Jelajahi Talent
            </button>
            <button
              onClick={() => onNavigate('/register')}
              className="min-h-11 rounded-2xl border border-purple-100 bg-white px-5 py-3 text-sm font-bold text-slate-800 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-slate-50 cursor-pointer"
            >
              Daftar Akun Customer
            </button>
          </div>
          <div className="mt-4">
            <button
              onClick={() => onNavigate('/daftar-talent')}
              className="min-h-10 px-2 text-sm font-semibold text-purple-700 hover:text-purple-900 hover:underline cursor-pointer"
            >
              Ingin bergabung menjadi Talent? Daftar di sini
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};

import React from 'react';
import { BrandLogo } from '../components/common/BrandLogo';
import { ShieldCheck, Heart, Sparkles, Users, Coffee, Ban, CheckCircle } from 'lucide-react';
import { AppRoute } from '../types/navigation';
import { CORE_VALUES } from '../utils/businessRules';

interface AboutPageProps {
  onNavigate: (path: AppRoute) => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ onNavigate }) => {
  return (
    <div className="relative isolate overflow-hidden py-7 sm:py-12 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#EEE5FF] via-[#F6F1FF] to-white">
      <div className="mx-auto w-full max-w-6xl px-3 sm:px-6 lg:px-8">
        {/* Hero Header */}
        <div className="text-center mx-auto mb-8 max-w-3xl rounded-[1.5rem] border border-white/90 bg-white/90 px-4 py-6 shadow-[0_24px_70px_-38px_rgba(76,29,149,0.35)] backdrop-blur-xl sm:px-10 sm:py-9">
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-white/80 text-purple-800 text-xs font-bold rounded-full mb-5 shadow-sm ring-1 ring-purple-100">
            <Sparkles className="w-3.5 h-3.5 text-purple-700" />
            <span>Kisah & Visi Kami</span>
          </div>
          <h1 className="text-2xl sm:text-5xl font-black text-[#1E0938] tracking-tight mb-4">
            Tentang YUKU
          </h1>
          <p className="text-base sm:text-lg text-purple-900/80 font-bold mb-4">
            YUKU, cara baru menemukan teman untuk setiap aktivitas.
          </p>
          <p className="text-sm sm:text-base text-slate-800 leading-relaxed">
            YUKU hadir sebagai pelopor platform sosial yang menggabungkan marketplace teman aktivitas berbayar, layanan profesional, dan komunitas di Indonesia. Pengguna dapat menemukan Talent untuk aktivitas online maupun offline, seperti kulineran, menonton, menghadiri acara, dan berbagi hobi.
          </p>
        </div>

        {/* Brand Story & Philosophy */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-6 items-stretch mb-8 sm:mb-12">
          <div className="lg:col-span-6 space-y-4 rounded-2xl border border-violet-100/80 bg-white p-4 shadow-sm shadow-[0_20px_55px_-38px_rgba(76,29,149,0.3)] backdrop-blur-xl sm:p-7 text-sm sm:text-base text-slate-700 leading-relaxed">
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">
              Menghadirkan Solusi Kesepian Modern di Tengah Hiruk-Pikuk Kota
            </h2>
            <p>
              Di era serba digital, banyak orang memiliki jadwal padat dan lingkaran pertemanan yang menyempit. Sering kali kita ingin mencoba kafe baru, menonton pertunjukan bioskop favorit, menghadiri resepsi pernikahan teman lama, atau sekadar berdiskusi santai tentang hobi—namun teman dekat sedang sibuk.
            </p>
            <p>
              YUKU hadir untuk menjembatani kebutuhan tersebut. Kami percaya bahwa setiap orang berhak menikmati momen sosial berkualitas tanpa harus merasa canggung atau terkekang oleh komitmen romantis.
            </p>
            <div className="p-5 rounded-2xl bg-purple-50/90 border border-purple-200/80 text-purple-950 font-medium shadow-inner shadow-purple-950/[0.025]">
              "Kami bukan aplikasi perjodohan, dan bukan penyedia layanan seksual. YUKU adalah panggung interaksi sosial sehat di mana waktu dan kebersamaan dihargai secara profesional."
            </div>
          </div>

          <div className="lg:col-span-6 bg-gradient-to-br from-[#1E0938] via-[#321052] to-[#6421A0] rounded-2xl p-5 sm:rounded-[2rem] sm:p-9 text-white shadow-[0_28px_65px_-24px_rgba(30,9,56,0.55)] ring-1 ring-white/15 relative overflow-hidden">
            <div className="relative z-10 space-y-6">
              <BrandLogo size="lg" showTagline={true} inverted={true} />
              <div className="space-y-3 pt-4 border-t border-purple-300/30 text-sm text-purple-100 leading-relaxed">
                <div>
                  <strong className="text-white block font-semibold text-sm">Cakupan Wilayah:</strong>
                  Layanan tersedia mengikuti wilayah dan ketersediaan Talent yang tercantum di aplikasi.
                </div>
                <div>
                  <strong className="text-white block font-semibold text-sm">Target Pengguna:</strong>
                  Semua gender dewasa (usia minimum 18 tahun) sebagai Customer maupun Talent.
                </div>
                <div>
                  <strong className="text-white block font-semibold text-sm">Prinsip Ruang:</strong>
                  Aktivitas offline wajib mengikuti aturan lokasi publik YUKU; aktivitas online dilakukan melalui kanal yang tersedia dan disepakati.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4 Pillars of Values */}
        <div className="mb-16">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1E0938]">
              Pilar Nilai Utama Kami
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {CORE_VALUES.map((val) => (
              <div
                key={val.title}
                className="bg-white p-4 sm:p-5 rounded-2xl border border-white shadow-[0_18px_45px_-32px_rgba(76,29,149,0.35)] ring-1 ring-purple-100/70 backdrop-blur-xl flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-28px_rgba(76,29,149,0.38)]"
              >
                <div>
                  <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center mb-3">
                    <CheckCircle className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-900 text-sm mb-2">{val.title}</h3>
                  <p className="text-sm text-slate-800 leading-relaxed">{val.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Call to action */}
        <div className="bg-white rounded-2xl border border-violet-100/80 p-5 sm:rounded-[2rem] sm:p-10 text-center max-w-4xl mx-auto shadow-[0_28px_70px_-38px_rgba(76,29,149,0.38)] ring-1 ring-purple-100 backdrop-blur-2xl">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-3">
            Ingin Mengalami Momen Nyata Bersama Teman Baru?
          </h2>
          <p className="text-sm sm:text-base text-slate-800 max-w-md mx-auto mb-6 leading-relaxed">
            Jelajahi profil Talent dan periksa ketersediaan layanan. Pengajuan booking mengikuti persyaratan akun, verifikasi, dan ketersediaan fitur.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => onNavigate('/talent')}
              className="min-h-11 px-5 py-3 bg-gradient-to-r from-[#6C1DC9] to-[#8B5CF6] text-white font-bold text-xs sm:text-sm rounded-2xl shadow-lg shadow-purple-900/15 hover:-translate-y-0.5 hover:shadow-xl transition-all cursor-pointer"
            >
              Jelajahi Talent
            </button>
            <button
              onClick={() => onNavigate('/register')}
              className="min-h-11 px-5 py-3 bg-white/90 hover:bg-purple-50 text-slate-800 font-bold text-xs sm:text-sm rounded-2xl border border-purple-100 shadow-sm hover:-translate-y-0.5 transition-all cursor-pointer"
            >
              Daftar Akun Customer
            </button>
          </div>
          <div className="mt-4">
            <button
              onClick={() => onNavigate('/daftar-talent')}
              className="text-xs font-semibold text-purple-700 hover:text-purple-900 hover:underline cursor-pointer"
            >
              Ingin bergabung menjadi Talent? Daftar di sini
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

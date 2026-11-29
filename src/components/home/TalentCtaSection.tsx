import React from 'react';
import { ArrowRight, CheckCircle2, Clock, ShieldCheck, Sparkles, MapPin, CalendarCheck } from 'lucide-react';

interface TalentCtaSectionProps {
  onExploreClick: () => void;
  onRegisterCustomerClick: () => void;
  onRegisterClick: () => void;
  onProfessionalRegisterClick: () => void;
}

export const TalentCtaSection: React.FC<TalentCtaSectionProps> = ({
  onExploreClick,
  onRegisterCustomerClick,
  onRegisterClick,
  onProfessionalRegisterClick,
}) => {
  return (
    <section className="relative mx-3 my-3 overflow-hidden rounded-[24px] bg-gradient-to-br from-[#260D3D] via-[#53169D] to-[#3D1174] py-5 text-white shadow-[0_12px_32px_rgba(38,13,61,0.14)] md:mx-0 md:my-6 md:rounded-[32px] md:py-20">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12 lg:gap-10">
          {/* Left Content: Customer-First */}
          <div className="lg:col-span-7">
            <span className="mb-1 block text-[9px] font-extrabold uppercase tracking-[0.16em] text-violet-200 sm:text-xs">
              Mulai Pengalaman Sosial Baru
            </span>
            <h2 className="mb-1.5 max-w-xl text-[21px] font-extrabold leading-tight tracking-[-0.04em] text-white sm:text-4xl md:mb-4">
              Temukan Pengalaman & Layanan yang Kamu Butuhkan
            </h2>
            <p className="mb-3 max-w-2xl text-[11px] leading-relaxed text-violet-100/85 sm:text-base md:mb-5">
              Temukan teman untuk aktivitas sosial atau layanan profesional. Cek profil, jadwal, dan detailnya sebelum memesan.
            </p>

            {/* Customer Feature Highlights */}
            <div className="mb-3 grid grid-cols-2 gap-x-3 gap-y-3 sm:mb-8 sm:gap-4">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-200 sm:h-4 sm:w-4" />
                <div>
                  <strong className="block text-[10px] font-bold leading-tight text-white sm:text-sm">
                    Proses Verifikasi Penyedia
                  </strong>
                  <span className="text-[9px] leading-snug text-violet-100/75 sm:text-xs">
                    Penyedia mengikuti proses verifikasi sesuai jenis layanan dan kebijakan YUKU.
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-200 sm:h-4 sm:w-4" />
                <div>
                  <strong className="block text-[10px] font-bold leading-tight text-white sm:text-sm">
                    Bebas Pilih Lokasi Publik
                  </strong>
                  <span className="text-[9px] leading-snug text-violet-100/75 sm:text-xs">
                    Bertemu nyaman di kafe, mall, bioskop, atau pilih sesi obrolan online.
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-200 sm:h-4 sm:w-4" />
                <div>
                  <strong className="text-white block font-semibold text-[11px] sm:text-sm leading-tight">
                    Detail Layanan Jelas
                  </strong>
                  <span className="text-purple-200/70 text-[11px] sm:text-xs leading-snug">
                    Lihat rincian layanan dan ketentuan sebelum mengajukan pesanan.
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-200 sm:h-4 sm:w-4" />
                <div>
                  <strong className="text-white block font-semibold text-[11px] sm:text-sm leading-tight">
                    Cek Detail Sebelum Memesan
                  </strong>
                  <span className="text-purple-200/70 text-[11px] sm:text-xs leading-snug">
                    Periksa detail layanan, jadwal, dan biaya sebelum melanjutkan proses pemesanan.
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:mt-0 sm:flex-row sm:items-center sm:gap-3">
              <button
                onClick={onExploreClick}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-xs font-extrabold text-[#53169D] shadow-[0_8px_22px_rgba(24,8,48,0.18)] ring-1 ring-white/20 transition-all hover:bg-violet-100 sm:px-7 sm:text-sm"
              >
                <span>Jelajahi Talent Sekarang</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={onRegisterCustomerClick}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-xs font-bold text-white shadow-[0_5px_16px_rgba(0,0,0,0.12)] transition-all hover:bg-white/20 sm:px-6 sm:text-sm"
              >
                <span>Daftar Akun Customer</span>
              </button>
            </div>
          </div>

          {/* Right Visual Card: Customer Quick Steps + Subtle Talent Link */}
          <div className="lg:col-span-5 space-y-3 sm:space-y-4">
            <div className="hidden lg:block p-7 rounded-[30px] bg-white/[0.10] backdrop-blur-xl border border-white/20 shadow-[0_24px_60px_rgba(0,0,0,0.24)] ring-1 ring-white/10 text-white">
              <div className="inline-block px-3 py-1 bg-white/10 rounded-full text-xs font-semibold text-amber-300 mb-5">
                Langkah Mulai untuk Customer
              </div>

              <div className="space-y-3.5 text-xs text-purple-100">
                <div className="flex items-start gap-3 pb-3 border-b border-white/10">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>1. Daftar akun Customer dan lengkapi verifikasi e-KTP 18+.</span>
                </div>
                <div className="flex items-start gap-3 pb-3 border-b border-white/10">
                  <MapPin className="w-4 h-4 text-violet-300 shrink-0 mt-0.5" />
                  <span>2. Pilih aktivitas, kota, dan Talent yang cocok dengan minatmu.</span>
                </div>
                <div className="flex items-start gap-3 pb-3 border-b border-white/10">
                  <CalendarCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>3. Tentukan jam pertemuan di ruang publik atau sesi online.</span>
                </div>
                <div className="flex items-start gap-3 pt-1">
                  <ShieldCheck className="w-4 h-4 text-pink-400 shrink-0 mt-0.5" />
                  <span>4. Nikmati momen pertemanan positif dengan perlindungan tim YUKU.</span>
                </div>
              </div>
            </div>

            {/* Secondary subtle Talent invitation */}
            <div className="flex items-center justify-between gap-3 rounded-[18px] border border-white/20 bg-white/[0.09] p-3 backdrop-blur-xl sm:rounded-[22px] sm:p-4">
              <div className="text-[13px]">
                <span className="font-bold text-white block">Bergabung bersama YUKU</span>
                <span className="text-purple-200/80 text-xs">
                  Pilih jalur sesuai peran dan keahlianmu.
                </span>
              </div>
              <div className="flex shrink-0 flex-col gap-1.5">
                <button
                  onClick={onRegisterClick}
                  className="min-h-9 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-[10px] font-bold text-white transition-colors hover:bg-white/20 sm:text-[11px]"
                >
                  Daftar Talent
                </button>
                <button
                  onClick={onProfessionalRegisterClick}
                  className="min-h-9 rounded-lg bg-white px-3 py-2 text-[10px] font-bold text-[#53169D] transition-colors hover:bg-violet-100 sm:text-[11px]"
                >
                  Daftar Profesional
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};


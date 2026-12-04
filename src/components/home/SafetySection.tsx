import React from 'react';
import { ShieldCheck, Ban, Lock, AlertCircle, FileCheck, PhoneCall } from 'lucide-react';

export const SafetySection: React.FC = () => {
  return (
    <section className="relative mx-3 my-3 overflow-hidden rounded-[20px] bg-transparent py-5 text-[#28133D] shadow-none md:mx-0 md:my-6 md:rounded-[24px] md:py-20">
      {/* Background glow */}

      <div className="relative z-10 mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 max-w-3xl md:mb-14">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[9px] font-bold text-[#6C1DC9] sm:text-xs md:mb-4">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Protokol Keamanan & Integritas Komunitas</span>
          </div>
          <h2 className="mb-1.5 text-[20px] font-extrabold leading-tight tracking-[-0.04em] text-[#28133D] sm:text-4xl md:mb-4">
            Keamanan, Privasi & Batasan Etika yang Tegas
          </h2>
          <p className="text-[11px] leading-relaxed text-slate-600 sm:text-base">
            YUKU didesain sejak awal dengan perlindungan ganda. Kami menciptakan ruang aman di mana setiap orang dapat memperluas pergaulan sosial tanpa rasa khawatir.
          </p>
        </div>

        {/* 3 Pillar Cards */}
        <div className="mb-3 -mx-3 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:mb-12 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 md:pb-0">
          {/* Card 1: Anti-Dating & Anti-Sexual Services */}
          <div className="flex w-[78vw] shrink-0 snap-start flex-col justify-between rounded-[18px] border border-[#6C1DC9]/10 bg-white p-3.5 shadow-[0_3px_12px_rgba(61,17,116,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#6C1DC9]/25 hover:shadow-[0_8px_20px_rgba(61,17,116,0.09)] active:scale-[0.99] sm:w-[60vw] md:w-auto md:rounded-[22px] md:p-6">
            <div>
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-[#7024C9] text-white transition-transform duration-200 hover:scale-105 md:mb-4 md:h-12 md:w-12">
                <Ban className="w-5 h-5 md:w-6 md:h-6" />
              </div>
              <h3 className="mb-1.5 text-[13px] font-extrabold leading-snug text-[#28133D] md:mb-2 md:text-lg">
                Bukan Layanan Kencan & Bukan Prostitusi
              </h3>
              <p className="mb-2 text-[10px] leading-relaxed text-slate-600 md:mb-4 md:text-sm">
                YUKU secara tegas melarang segala bentuk permintaan bernuansa asmara, rayuan sensual, atau layanan seksual. Pelanggaran terhadap aturan ini berakibat sanksi blokir permanen dan tindakan hukum.
              </p>
            </div>
            <div className="flex items-center gap-1.5 border-t border-white/10 pt-2.5 text-[10px] font-bold text-[#6C1DC9] md:pt-3 md:text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Zero-Tolerance Policy</span>
            </div>
          </div>

          {/* Card 2: 18+ & ID Verification */}
          <div className="flex w-[78vw] shrink-0 snap-start flex-col justify-between rounded-[18px] border border-[#6C1DC9]/10 bg-white p-3.5 shadow-[0_3px_12px_rgba(61,17,116,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#6C1DC9]/25 hover:shadow-[0_8px_20px_rgba(61,17,116,0.09)] active:scale-[0.99] sm:w-[60vw] md:w-auto md:rounded-[22px] md:p-6">
            <div>
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-[#7024C9] text-white transition-transform duration-200 hover:scale-105 md:mb-4 md:h-12 md:w-12">
                <FileCheck className="w-5 h-5 md:w-6 md:h-6" />
              </div>
              <h3 className="mb-1.5 text-[13px] font-extrabold leading-snug text-[#28133D] md:mb-2 md:text-lg">
                Verifikasi Usia Wajib 18+ (KTP)
              </h3>
              <p className="mb-2 text-[10px] leading-relaxed text-slate-600 md:mb-4 md:text-xs">
                Baik Customer maupun Talent wajib melalui proses validasi identitas resmi. Kami menjamin tidak ada pengguna di bawah umur demi menjaga keamanan hukum dan etika sosial.
              </p>
            </div>
            <div className="flex items-center gap-1.5 border-t border-white/10 pt-2.5 text-[10px] font-bold text-[#6C1DC9] md:pt-3 md:text-xs">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Data Identitas Terenkripsi</span>
            </div>
          </div>

          {/* Card 3: Public Spaces Only */}
          <div className="snap-start shrink-0 w-[82vw] sm:w-[60vw] md:w-auto p-3 md:p-6 rounded-[18px] bg-white border border-[#6C1DC9]/10 shadow-[0_3px_12px_rgba(61,17,116,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#6C1DC9]/25 hover:shadow-[0_8px_20px_rgba(61,17,116,0.09)] active:scale-[0.99] flex flex-col justify-between">
            <div>
              <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-[#7024C9] text-white transition-transform duration-200 hover:scale-105 md:mb-4 md:h-12 md:w-12">
                <ShieldCheck className="w-5 h-5 md:w-6 md:h-6" />
              </div>
              <h3 className="text-[13px] md:text-lg font-extrabold text-[#28133D] mb-1.5 md:mb-2">
                Zona Publik & Pusat Bantuan
              </h3>
              <p className="text-xs md:text-xs text-slate-600 leading-relaxed mb-2 md:mb-4">
                Pertemuan langsung hanya diizinkan di fasilitas umum beramai-ramai seperti kafe, restoran, mall, atau gedung pertemuan. Dilarang keras bertemu di kamar hotel atau kediaman pribadi tertutup.
              </p>
            </div>
            <div className="flex items-center gap-1.5 border-t border-white/10 pt-2.5 text-[10px] font-bold text-[#6C1DC9] md:pt-3 md:text-xs">
              <PhoneCall className="w-4 h-4 shrink-0" />
              <span>Dukungan Laporan Insiden Cepat</span>
            </div>
          </div>
        </div>
        <p className="mt-1 text-center text-[10px] text-violet-200/80 md:hidden">
          Geser kartu ke samping untuk melihat semua aturan keamanan.
        </p>
      </div>
    </section>
  );
};

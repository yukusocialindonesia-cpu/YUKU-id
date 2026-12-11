import React from 'react';
import { ShieldCheck, HeartHandshake, Ban, Users } from 'lucide-react';

export const SafetyPledgeBanner: React.FC = () => {
  return (
    <section
      aria-label="Komitmen Integritas dan Keselamatan YUKU"
      className="yuku-safety-pledge w-full px-3 py-3 sm:px-6 sm:py-4 lg:px-8"
    >
      <div className="yuku-safety-pledge-card mx-auto flex max-w-7xl flex-col gap-3 rounded-2xl border border-[#E7E7EB] bg-white px-3 py-3 shadow-[0_3px_12px_rgba(27,20,37,0.045)] sm:gap-4 sm:px-4 sm:py-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2EEF7] text-[#6819C8]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold tracking-tight text-[#24212A]">
              Komitmen Integritas & Keselamatan YUKU
            </h4>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#77747F] sm:text-xs">
              Social Experience & Paid Companionship Marketplace pertama yang aman dan beradab di Indonesia.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#EEEEF1] pt-3 text-[11px] font-medium text-[#55515D] sm:gap-x-4 md:border-0 md:pt-0">
          <div className="flex items-center gap-1.5">
            <Ban className="h-3.5 w-3.5 shrink-0 text-[#8A4BD2]" />
            <span>Bukan Aplikasi Kencan</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Ban className="h-3.5 w-3.5 shrink-0 text-[#8A4BD2]" />
            <span>Bukan Layanan Seksual</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 shrink-0 text-[#8A4BD2]" />
            <span>Wajib 18+ Tahun</span>
          </div>
          <div className="flex items-center gap-1.5">
            <HeartHandshake className="h-3.5 w-3.5 shrink-0 text-[#8A4BD2]" />
            <span>Ruang Publik & Aman</span>
          </div>
        </div>
      </div>
    </section>
  );
};

import React from 'react';
import { ShieldCheck, HeartHandshake, Ban, Users } from 'lucide-react';

interface SafetyPledgeBannerProps { compact?: boolean; }

export const SafetyPledgeBanner: React.FC<SafetyPledgeBannerProps> = ({ compact = false }) => {
  return (
    <section
      aria-label="Komitmen Integritas dan Keselamatan YUKU"
      className={`yuku-safety-pledge w-full ${compact ? "px-3 py-1.5 sm:px-6 sm:py-2" : "px-3 py-3 sm:px-6 sm:py-4"} lg:px-8`}
    >
      <div className={`yuku-safety-pledge-card mx-auto flex max-w-7xl flex-col rounded-2xl border border-[#E7E7EB] bg-white shadow-[0_3px_12px_rgba(27,20,37,0.045)] md:flex-row md:items-center md:justify-between ${compact ? "gap-2 px-3 py-2 sm:px-4 sm:py-2.5" : "gap-3 px-3 py-3 sm:gap-4 sm:px-4 sm:py-4"}`}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2EEF7] text-[#6819C8]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold tracking-tight text-[#24212A]">
              Komitmen Integritas & Keselamatan YUKU
            </h4>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#77747F] sm:text-xs">
              Ruang pertemanan dan aktivitas bersama yang mengutamakan keamanan serta saling menghormati.
            </p>
          </div>
        </div>

        <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[#EEEEF1] text-[11px] font-medium text-[#55515D] sm:gap-x-4 md:border-0 md:pt-0 ${compact ? "pt-2" : "pt-3"}`}>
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

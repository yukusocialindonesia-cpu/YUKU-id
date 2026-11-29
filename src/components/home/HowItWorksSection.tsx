import React from 'react';
import { HOW_IT_WORKS_STEPS } from '../../utils/contentData';
import { ArrowRight, Search, CalendarCheck, ClipboardCheck, Star, BadgeCheck, Lock, Headphones, Heart } from 'lucide-react';

const STEP_ICONS = [Search, CalendarCheck, ClipboardCheck, Star];

const TRUST_ITEMS = [
  { label: 'Profil Terverifikasi', Icon: BadgeCheck },
  { label: 'Data Aman', Icon: Lock },
  { label: 'Dukungan Admin', Icon: Headphones },
  { label: 'Komunitas Positif', Icon: Heart },
];

interface HowItWorksSectionProps {
  onLearnMoreClick: () => void;
}

export const HowItWorksSection: React.FC<HowItWorksSectionProps> = ({ onLearnMoreClick }) => {
  return (
    <section className="bg-gradient-to-b from-white via-[#FCFAFF] to-[#F8F5FF] py-5 md:py-16">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-10">
          {/* Cara Kerja */}
          <div className="lg:col-span-8">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#6C1DC9] sm:text-[11px]">
              Alur Mudah & Transparan
            </span>
            <h2 className="mb-2 text-[19px] font-extrabold tracking-[-0.04em] text-[#3D1174] sm:mb-5 sm:text-2xl">
              Cara Kerja YUKU
            </h2>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              {HOW_IT_WORKS_STEPS.map((item, index) => {
                const Icon = STEP_ICONS[index % STEP_ICONS.length];
                return (
                  <div
                    key={item.step}
                    className="flex flex-col items-center rounded-[17px] border border-[#6C1DC9]/10 bg-white p-2.5 text-center shadow-[0_5px_14px_rgba(61,17,116,0.045)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_12px_24px_rgba(76,29,149,0.10)] sm:rounded-[22px] sm:p-4"
                  >
                    <div className="relative mb-1.5 sm:mb-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#53169D] to-[#8B5CF6] text-white shadow-[0_5px_12px_rgba(126,34,206,0.22)] ring-2 ring-white sm:h-12 sm:w-12 sm:rounded-2xl">
                        <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                      </span>
                      <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#8B5CF6] text-[9px] font-black text-white ring-2 ring-white sm:h-5 sm:w-5 sm:text-[11px]">
                        {index + 1}
                      </span>
                    </div>
                    <h3 className="mb-1 text-[13px] font-extrabold leading-tight tracking-tight text-[#3D1174] sm:text-sm">{item.title}</h3>
                    <p className="line-clamp-4 text-[12px] leading-relaxed text-slate-600 sm:text-[13px]">{item.description}</p>
                  </div>
                );
              })}
            </div>

            {/* Simbol alur berupa ikon di bawah kartu langkah */}
            <div
              className="mt-2 flex items-center justify-center gap-1.5 sm:mt-3 sm:gap-3"
              aria-label="Alur proses YUKU: cari talent, pilih jadwal, konfirmasi aktivitas, dan beri ulasan"
            >
              {HOW_IT_WORKS_STEPS.map((item, index) => {
                const Icon = STEP_ICONS[index % STEP_ICONS.length];
                return (
                  <React.Fragment key={item.step}>
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-[#6C1DC9]/15 bg-white text-[#6C1DC9] shadow-sm sm:h-10 sm:w-10"
                      title={item.title}
                    >
                      <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" aria-hidden="true" />
                    </span>
                    {index < HOW_IT_WORKS_STEPS.length - 1 && (
                      <ArrowRight className="h-4 w-4 shrink-0 text-purple-400" aria-hidden="true" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <button
              onClick={onLearnMoreClick}
              className="mt-2 inline-flex min-h-10 items-center gap-2 text-[12px] font-extrabold text-[#6C1DC9] transition-colors hover:text-[#3D1174] sm:mt-5 sm:min-h-11 sm:text-sm"
            >
              <span>Pelajari Pedoman Etika & Panduan Lengkap</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Keamanan & Kepercayaan */}
          <div className="hidden lg:block lg:col-span-4 lg:border-l lg:border-purple-100 lg:pl-10">
            <span className="text-[11px] font-bold text-purple-700 tracking-wider uppercase block">
              Privasi & Keamanan
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E0938] tracking-tight mb-1">
              Keamanan & Kepercayaan
            </h2>
            <p className="text-sm text-slate-500 mb-4 md:mb-5">Privasi dan keamananmu adalah prioritas kami.</p>
            <div className="grid grid-cols-2 lg:grid-cols-2 gap-3 sm:gap-3">
              {TRUST_ITEMS.map(({ label, Icon }) => (
                <div key={label} className="flex flex-col lg:flex-row items-center lg:gap-3 text-center lg:text-left">
                  <span className="w-9 h-9 md:w-12 md:h-12 shrink-0 rounded-2xl bg-white/90 border border-purple-100 text-purple-700 shadow-[0_8px_20px_rgba(76,29,149,0.08)] flex items-center justify-center">
                    <Icon className="w-5 h-5 md:w-6 md:h-6" />
                  </span>
                  <span className="mt-1.5 lg:mt-0 text-xs lg:text-sm font-semibold text-slate-700 leading-tight">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

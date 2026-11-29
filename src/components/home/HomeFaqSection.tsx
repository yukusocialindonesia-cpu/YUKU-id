import React, { useState } from 'react';
import { ChevronDown, ArrowRight } from 'lucide-react';
import { FAQ_ITEMS } from '../../utils/contentData';

interface HomeFaqSectionProps {
  onViewAllFaqClick: () => void;
}

export const HomeFaqSection: React.FC<HomeFaqSectionProps> = ({ onViewAllFaqClick }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const toggleItem = (idx: number) => {
    setOpenIndex(openIndex === idx ? null : idx);
  };

  return (
    <section className="border-t border-[#6C1DC9]/[0.08] bg-gradient-to-b from-[#F8F5FF] via-white to-[#FCFAFF] py-5 md:py-20">
      <div className="mx-auto max-w-4xl px-3 sm:px-6 lg:px-8">
        <div className="text-center mb-4 md:mb-12">
          <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#6C1DC9] sm:text-xs">
            Pertanyaan Umum
          </span>
          <h2 className="mb-1.5 text-[19px] font-extrabold leading-tight tracking-[-0.04em] text-[#3D1174] sm:text-3xl md:mb-3">
            Sering Ditanyakan Seputar YUKU
          </h2>
          <p className="mx-auto max-w-2xl text-[11px] leading-relaxed text-slate-600 sm:text-sm">
            Jawaban transparan mengenai konsep pertemanan berbayar, keamanan, dan aturan platform.
          </p>
        </div>

        <div className="space-y-2 sm:space-y-3">
          {FAQ_ITEMS.slice(0, 5).map((item, idx) => (
            <div
              key={item.q}
              className="overflow-hidden rounded-[16px] border border-[#6C1DC9]/10 bg-white shadow-[0_5px_16px_rgba(61,17,116,0.045)] transition-all duration-200"
            >
              <button
                type="button"
                onClick={() => toggleItem(idx)}
                aria-expanded={openIndex === idx}
                className="flex min-h-12 w-full items-center justify-between gap-3 bg-white px-3.5 py-3 text-left text-[12px] font-bold text-[#3D1174] transition-colors hover:bg-[#F6F1FF] sm:min-h-14 sm:px-5 sm:py-4 sm:text-base"
              >
                <span className="text-sm sm:text-base leading-snug">{item.q}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#8B5CF6] transition-transform duration-200 sm:h-5 sm:w-5 ${
                    openIndex === idx ? 'rotate-180 text-purple-600' : ''
                  }`}
                />
              </button>

              {openIndex === idx && (
                <div className="border-t border-[#6C1DC9]/[0.08] bg-[#FEFDFF] px-3.5 py-3 text-[11px] leading-relaxed text-slate-600 sm:px-5 sm:py-4 sm:text-sm">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-3 text-center sm:mt-8">
          <button
            onClick={onViewAllFaqClick}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[#F6F1FF] px-4 text-[11px] font-extrabold text-[#6C1DC9] transition-colors hover:bg-[#6C1DC9]/10 sm:min-h-11 sm:text-sm"
          >
            <span>Buka Pusat Bantuan & FAQ Lengkap</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};

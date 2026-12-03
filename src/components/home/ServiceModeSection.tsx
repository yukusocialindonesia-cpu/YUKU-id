import React from 'react';
import { MapPin, Video, ArrowRight } from 'lucide-react';

interface ServiceModeSectionProps {
  onSelectMode: (mode: 'offline' | 'online') => void;
}

export const ServiceModeSection: React.FC<ServiceModeSectionProps> = ({ onSelectMode }) => {
  const modes = [
    {
      id: 'offline' as const,
      title: 'Teman Offline (IRL)',
      description: 'Bertemu dan beraktivitas langsung.',
      action: 'Cari teman Offline (IRL)',
      Icon: MapPin,
    },
    {
      id: 'online' as const,
      title: 'Teman Online',
      description: 'Ngobrol dan berinteraksi dari mana saja.',
      action: 'Cari teman online',
      Icon: Video,
    },
  ];

  return (
    <section className="yuku-home-service-mode relative w-full bg-transparent pt-3 pb-4 sm:py-8">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-end justify-between gap-3 sm:mb-5">
          <div className="min-w-0">
            <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#8B6AAE] sm:text-[11px]">
              PILIH CARA MENEMANI
            </span>
            <h2 className="text-[18px] font-extrabold tracking-[-0.045em] text-[#28133D] sm:text-2xl">
              Pilih Offline (IRL) atau Online
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-[#81758E] sm:text-sm">
              Sesuaikan pengalaman dengan yang kamu inginkan.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {modes.map(({ id, title, description, action, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectMode(id)}
              className="yuku-home-service-mode-card group flex min-h-[96px] min-w-0 flex-col items-start rounded-[18px] border border-[#E5D9F2] bg-white p-3 text-left shadow-[0_4px_14px_rgba(79,22,157,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#B99AE8] hover:shadow-[0_9px_22px_rgba(79,22,157,0.10)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#661EC8]/35 sm:min-h-[142px] sm:rounded-[22px] sm:p-5"
            >
              <span className="yuku-home-service-mode-icon mb-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px] bg-gradient-to-br from-[#F1E7FF] to-[#E4D2FF] text-[#651BC4] sm:mb-3 sm:h-10 sm:w-10 sm:rounded-[13px]">
                <Icon className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={2.2} />
              </span>
              <span className="yuku-home-service-mode-title block text-[12px] font-extrabold leading-tight text-[#3D1768] sm:text-base">{title}</span>
              <span className="mt-1 hidden text-xs leading-relaxed text-[#81758E] sm:block">{description}</span>
              <span className="yuku-home-service-mode-action mt-auto inline-flex items-center gap-1 pt-1.5 text-[9px] font-bold text-[#6C1DC9] sm:pt-3 sm:text-xs">
                {action}
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1 sm:h-3.5 sm:w-3.5" />
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

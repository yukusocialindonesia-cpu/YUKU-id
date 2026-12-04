import React from 'react';
import { MapPin, Video, ArrowRight } from 'lucide-react';

interface ServiceModeSectionProps {
  onSelectMode: (mode: 'offline' | 'online') => void;
}

export const ServiceModeSection: React.FC<ServiceModeSectionProps> = ({ onSelectMode }) => {
  const modes = [
    {
      id: 'offline' as const,
      title: 'Offline (IRL)',
      description: 'Bertemu langsung',
      Icon: MapPin,
    },
    {
      id: 'online' as const,
      title: 'Online',
      description: 'Temani secara virtual',
      Icon: Video,
    },
  ];

  return (
    <section className="yuku-home-service-mode relative w-full bg-transparent pt-2 pb-3 sm:py-6">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-2.5 flex items-end justify-between gap-3 sm:mb-4">
          <div className="min-w-0">
            <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#8B6AAE] sm:text-[11px]">
              PILIH CARA MENEMANI
            </span>
            <h2 className="text-[18px] font-extrabold tracking-[-0.045em] text-[#28133D] sm:text-2xl">
              Offline atau Online?
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          {modes.map(({ id, title, description, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectMode(id)}
              className="yuku-home-service-mode-card group flex min-h-[76px] min-w-0 items-center gap-2 rounded-[17px] border border-[#E7DDF2] bg-white/95 px-2.5 py-2 text-left shadow-[0_4px_14px_rgba(79,22,157,0.06)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#B99AE8] hover:shadow-[0_8px_20px_rgba(79,22,157,0.12)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#661EC8]/35 sm:min-h-[94px] sm:gap-3 sm:rounded-[21px] sm:px-4 sm:py-3"
            >
              <span className="yuku-home-service-mode-icon relative flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-[#7626D0] via-[#7626D0] to-[#C34BCB] text-white shadow-[0_4px_11px_rgba(111,34,190,0.28)] ring-1 ring-white/70 sm:h-11 sm:w-11 sm:rounded-[15px]">
                <span className="absolute inset-[1px] rounded-[12px] bg-gradient-to-br from-white/20 to-transparent sm:rounded-[14px]" />
                <Icon className="relative h-[19px] w-[19px] drop-shadow-sm sm:h-5 sm:w-5" strokeWidth={2.1} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-extrabold leading-tight text-[#3D1768] sm:text-sm">{title}</span>
                <span className="mt-1 block text-[9px] leading-tight text-[#81758E] sm:text-[11px]">{description}</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#8A48C8] transition-transform group-hover:translate-x-0.5 sm:h-4 sm:w-4" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

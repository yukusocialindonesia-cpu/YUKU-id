import React from 'react';
import { ArrowRight } from 'lucide-react';
import { YukuIcon } from '../common/YukuIcon';

interface ServiceModeSectionProps {
  onSelectMode: (mode: 'offline' | 'online') => void;
}

export const ServiceModeSection: React.FC<ServiceModeSectionProps> = ({ onSelectMode }) => {
  const modes = [
    {
      id: 'offline' as const,
      title: 'Teman Offline',
      description: 'Jalan, makan, atau beraktivitas bareng',
      icon: 'friends' as const,
    },
    {
      id: 'online' as const,
      title: 'Teman Online',
      description: 'Ngobrol dan temani aktivitas secara online',
      icon: 'messages' as const,
    },
  ];

  return (
    <section className="yuku-home-service-mode relative w-full bg-transparent pt-0 pb-1 sm:py-6">
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center justify-between gap-3 sm:mb-4">
          <h2 className="text-[20px] font-extrabold tracking-[-0.045em] text-[#28133D] sm:text-2xl">
            Offline atau Online?
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          {modes.map(({ id, title, description, icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectMode(id)}
              className="yuku-home-service-mode-card group flex min-h-[84px] min-w-0 items-center gap-2.5 rounded-[20px] border border-[#E9E0F3] bg-white px-3 py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C9AFE6] hover:bg-[#EDE0F8] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#661EC8]/35 sm:min-h-[94px] sm:gap-3 sm:rounded-[21px] sm:px-4 sm:py-3"
            >
              <span className="yuku-home-service-mode-icon relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[15px] bg-[#7024C9] text-white transition-transform duration-200 group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none sm:h-12 sm:w-12 sm:rounded-[16px]">
                              <YukuIcon name={icon} className="relative h-[22px] w-[22px] transition-transform duration-200 group-hover:rotate-[-4deg] sm:h-6 sm:w-6 motion-reduce:transition-none" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-extrabold leading-tight text-[#3D1768] sm:text-sm">{title}</span>
                <span className="mt-1 block text-[10px] leading-snug text-[#81758E] sm:text-xs">{description}</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#7024C9] transition-transform group-hover:translate-x-0.5 sm:h-4 sm:w-4" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

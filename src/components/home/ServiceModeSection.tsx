import React from 'react';
import { Capacitor } from '@capacitor/core';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { YukuIcon } from '../common/YukuIcon';

interface ServiceModeSectionProps {
  onSelectMode: (mode: 'offline' | 'online') => void;
}

export const ServiceModeSection: React.FC<ServiceModeSectionProps & { isCompact?: boolean }> = ({ onSelectMode, isCompact = false }) => {
  const isAndroidNative = Capacitor.getPlatform() === 'android';
  const useCompactLayout = isAndroidNative || isCompact;
  const modes = [
    {
      id: 'offline' as const,
      title: 'Teman Offline',
      description: 'Jalan, makan, dan aktivitas bareng',
      iconName: 'friends' as const,
    },
    {
      id: 'online' as const,
      title: 'Teman Online',
      description: 'Ngobrol dan temani aktivitas online',
      iconName: 'messages' as const,
    },
  ];

  return (
    <section className={`yuku-home-service-mode relative w-full bg-transparent pt-0 pb-1 sm:py-6 ${isAndroidNative ? 'yuku-home-mode-editorial' : ''}`}>
      <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center justify-between gap-3 sm:mb-4">
          <div>
            {useCompactLayout && <p className="yuku-home-mode-kicker">MULAI DARI SINI</p>}
            <h2 className="text-[14px] font-extrabold tracking-[-0.045em] text-[#24212A] sm:text-2xl">
              Offline atau Online?
            </h2>
          </div>
        </div>

        <div className="yuku-home-mode-joined grid grid-cols-2 gap-2.5 sm:gap-4">
          {modes.map(({ id, title, description, iconName }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectMode(id)}
              className={`yuku-home-service-mode-card yuku-home-mode-option yuku-home-mode-option--${id} group flex min-h-[52px] min-w-0 items-center gap-1.5 rounded-[12px] border border-[#E7E7EB] bg-white px-2 py-1.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D6C6E6] hover:bg-[#FAFAFB] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#661EC8]/35 sm:min-h-[94px] sm:gap-3 sm:rounded-[21px] sm:px-4 sm:py-3`}
            >
              <span className="yuku-home-service-mode-icon relative flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-[9px] bg-[#6418B8] text-white transition-transform duration-200 group-active:scale-95 motion-reduce:transition-none sm:h-11 sm:w-11 sm:rounded-[14px]">
                <YukuIcon name={iconName} className="h-[18px] w-[18px]" variant="plain" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-extrabold leading-tight text-[#24212A] sm:text-sm">{title}</span>
                <span className="mt-0.5 block text-[8px] leading-[1.2] text-[#6B6872] sm:mt-1 sm:text-xs">{description}</span>
              </span>
              {useCompactLayout ? <ArrowUpRight className="h-4 w-4 shrink-0" /> : <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6819C8] transition-transform group-hover:translate-x-0.5 sm:h-4 sm:w-4" />}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

import React from 'react';
import { Capacitor } from '@capacitor/core';
import { Menu } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { NotificationBell } from '../common/NotificationBell';
import { AppRoute } from '../../types/navigation';

interface HomeHeaderProps {
  userId: string | null;
  userRole?: string | null;
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
  scrolled?: boolean;
}

/**
 * One mobile home header for guest and authenticated sessions.
 * Both action slots stay mounted so login never shifts the brand position.
 */
export const HomeHeader: React.FC<HomeHeaderProps> = ({
  userId,
  userRole,
  onNavigate,
  scrolled = false,
}) => {
  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  return (
  <header
    className={`yuku-native-home-brand yuku-home-brand-row hidden items-center justify-between gap-3 px-4${scrolled ? ' yuku-home-brand-scrolled' : ''}`}
    aria-label="Header YUKU"
  >
    <div className="yuku-home-header-logo">
      <BrandLogo
        size="md"
        showTagline={false}
        className="[&>img]:!h-[36px]"
        onClick={() => onNavigate('/')}
      />
    </div>
    <div className="yuku-home-header-actions" aria-label="Aksi header">
      {userId ? (
        <NotificationBell userId={userId} userRole={userRole} onNavigate={onNavigate} />
      ) : (
        <span className="yuku-home-header-action-placeholder" aria-hidden="true" />
      )}
      {!isNativeAndroid && (
        <button
          type="button"
          className="yuku-home-header-menu"
          aria-label="Buka menu YUKU"
          aria-haspopup="dialog"
          onClick={() => window.dispatchEvent(new Event('yuku:open-mobile-menu'))}
        >
          <Menu aria-hidden="true" className="h-[18px] w-[18px]" />
        </button>
      )}
    </div>
  </header>
  );
};

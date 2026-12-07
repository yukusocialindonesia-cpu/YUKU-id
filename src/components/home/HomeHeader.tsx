import React from 'react';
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
 * One native home header for both guest and authenticated sessions.
 * The action slot is always 44px wide so authentication never changes
 * the brand's horizontal position or the header's measured height.
 */
export const HomeHeader: React.FC<HomeHeaderProps> = ({
  userId,
  userRole,
  onNavigate,
  scrolled = false,
}) => (
  <header
    className={`yuku-native-home-brand yuku-home-brand-row hidden items-center justify-between gap-3 px-4${scrolled ? ' yuku-home-brand-scrolled' : ''}`}
    aria-label="Header YUKU"
  >
    <div className="yuku-home-header-logo">
      <BrandLogo
        size="md"
        showTagline={false}
        inverted
        className="[&>div]:!rounded-full [&>div]:!bg-white [&>div]:!backdrop-blur-none [&>div]:!px-3 [&>div]:!py-0 [&>div]:!shadow-none [&>div]:!ring-0 [&>div]:!border-white [&>div>img]:!h-[36px]"
        onClick={() => onNavigate('/')}
      />
    </div>
    <div className="yuku-home-header-actions" aria-label={userId ? 'Notifikasi' : undefined}>
      {userId ? (
        <NotificationBell userId={userId} userRole={userRole} onNavigate={onNavigate} />
      ) : (
        <span className="yuku-home-header-action-placeholder" aria-hidden="true" />
      )}
    </div>
  </header>
);

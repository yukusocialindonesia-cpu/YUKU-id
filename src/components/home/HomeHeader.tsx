import React from 'react';
import { Search } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { NotificationBell } from '../common/NotificationBell';
import { AppRoute } from '../../types/navigation';

interface HomeHeaderProps {
  userId: string | null;
  userRole?: string | null;
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
  scrolled?: boolean;
  showNotifications?: boolean;
  searchValue: string;
  onSearchValueChange: (value: string) => void;
  onSearch: () => void;
  searchPlaceholder: string;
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
  showNotifications = true,
  searchValue,
  onSearchValueChange,
  onSearch,
  searchPlaceholder,
}) => {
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
    <form
      className="yuku-home-header-search"
      role="search"
      onSubmit={(event) => { event.preventDefault(); onSearch(); }}
    >
      <Search aria-hidden="true" />
      <input
        type="search"
        value={searchValue}
        onChange={(event) => onSearchValueChange(event.target.value)}
        placeholder={searchPlaceholder || 'Cari aktivitas atau kota'}
        aria-label="Cari aktivitas atau kota"
      />
    </form>
    <div className="yuku-home-header-actions" aria-label="Aksi header">
      {userId && showNotifications ? (
        <NotificationBell userId={userId} userRole={userRole} onNavigate={onNavigate} />
      ) : (
        <span className="yuku-home-header-action-placeholder" aria-hidden="true" />
      )}
    </div>
  </header>
  );
};

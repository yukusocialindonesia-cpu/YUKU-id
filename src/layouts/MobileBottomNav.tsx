import React from 'react';
import { Home, Search, Bookmark, User, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';

interface MobileBottomNavProps {
  currentPath: string;
  onNavigate: (path: AppRoute) => void;
}

type NavEntry = {
  label: string;
  route: AppRoute | null;
  icon: React.ReactNode;
  onPress: () => void;
};

/**
 * Navigasi floating khusus HP.
 * Tujuan menu mengikuti capability snapshot, dengan fallback ke role lama.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ currentPath, onNavigate }) => {
  const { user, role, accessSnapshot, isAuthLoading } = useAuth();
  const loggedIn = Boolean(user);
  const icon = 'w-5 h-5 sm:w-[21px] sm:h-[21px]';
  const customerAvailable = accessSnapshot?.capabilities.customer.available ?? (role === 'customer' || role === 'talent');
  const talentWorkspaceAvailable = accessSnapshot
    ? accessSnapshot.capabilities.talent?.status === 'approved'
    : role === 'talent';
  const ordersRoute: AppRoute | null =
    role === 'admin' ? '/admin' : customerAvailable ? '/riwayat-booking' : talentWorkspaceAvailable ? '/dashboard-talent' : null;

  const profileRoute: AppRoute | null = !loggedIn
    ? '/login'
    : role === 'admin'
      ? '/admin'
      : customerAvailable
        ? '/profil-saya'
        : talentWorkspaceAvailable
          ? '/dashboard-talent'
          : accessSnapshot?.capabilities.professionalProvider
            ? '/daftar-jasa-profesional'
            : accessSnapshot?.capabilities.merchantMemberships.some((membership) => membership.status === 'active')
              ? '/merchant-center'
              : null;

  const openProfile = () => {
    if (profileRoute) {
      onNavigate(profileRoute);
      return;
    }
    // Sesi aktif tetapi belum memiliki workspace yang dapat dibuka.
    window.dispatchEvent(new CustomEvent('yuku:open-menu'));
  };

  const items: NavEntry[] = [
    { label: 'Beranda', route: '/', icon: <Home className={icon} strokeWidth={2.1} />, onPress: () => onNavigate('/') },
    { label: 'Jelajah', route: '/talent', icon: <Search className={icon} strokeWidth={2.1} />, onPress: () => onNavigate('/talent') },
    { label: 'Komunitas', route: '/komunitas', icon: <Users className={icon} strokeWidth={2.1} />, onPress: () => onNavigate('/komunitas') },
    {
      label: 'Menu',
      route: ordersRoute,
      icon: <Bookmark className={icon} strokeWidth={2.1} />,
      onPress: () => {
        if (!loggedIn) {
          onNavigate('/login');
        } else if (ordersRoute) {
          onNavigate(ordersRoute);
        } else {
          window.dispatchEvent(new CustomEvent('yuku:open-menu'));
        }
      },
    },
    { label: 'Profil', route: profileRoute, icon: <User className={icon} strokeWidth={2.1} />, onPress: openProfile },
  ];

  const navShell =
    'md:hidden fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+8px)] z-40 mx-auto w-[calc(100%-16px)] sm:w-[calc(100%-24px)] max-w-[480px] rounded-[20px] border border-[#E9E1F2] bg-white px-1.5 py-1 shadow-[0_8px_24px_rgba(61,17,116,0.14)]';

  if (isAuthLoading) {
    return (
      <nav aria-hidden="true" className={navShell}>
        <div className="grid min-h-[48px] grid-cols-5" />
      </nav>
    );
  }

  return (
    <nav aria-label="Navigasi utama YUKU" className={navShell}>
      <ul className="grid grid-cols-5 gap-0.5 sm:gap-1">
        {items.map((item) => {
          const active =
            item.route !== null &&
            (currentPath === item.route ||
              (item.route !== '/' && currentPath.startsWith(item.route)));

          return (
            <li key={item.label} className="min-w-0">
              <button
                type="button"
                onClick={item.onPress}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[10px] font-semibold transition-colors duration-200 active:scale-95 ${
                  active
                    ? 'bg-transparent text-[#6C1DC9]'
                    : 'text-[#9298A7] hover:bg-[#F8F5FC] hover:text-[#6C1DC9]'
                }`}
              >
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-200 ${
                  active
                    ? 'bg-[#EEE5FF] text-[#6C1DC9]'
                    : 'text-[#9298A7] group-hover:text-[#6C1DC9]'
                }`}>
                  {item.icon}
                </span>
                <span className={`max-w-full truncate leading-none ${active ? "font-extrabold text-[#53169D]" : ""}`}>{item.label}</span>
                {active && (
                  
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

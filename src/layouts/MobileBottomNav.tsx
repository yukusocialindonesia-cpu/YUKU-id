import React from 'react';
import { Home, Search, MoreHorizontal, User, Users } from 'lucide-react';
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
 * Navigasi bawah yang menempel penuh pada tepi layar HP.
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
      icon: <MoreHorizontal className={icon} strokeWidth={2.1} />,
      onPress: () => {
        if (!loggedIn) {
          window.dispatchEvent(new CustomEvent('yuku:open-menu'));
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
    'md:hidden fixed inset-x-0 bottom-0 z-50 w-full max-w-none rounded-none border-0 border-t border-[#6C1DC9]/12 bg-white/96 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+8px)] shadow-[0_-8px_28px_rgba(61,17,116,0.10)] backdrop-blur-xl';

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
                    ? 'bg-[#F6F1FF] text-[#6C1DC9]'
                    : 'text-[#81758E] hover:bg-[#F6F1FF] hover:text-[#8B5CF6]'
                }`}
              >
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-200 ${
                  active
                    ? 'bg-gradient-to-br from-[#53169D] to-[#6C1DC9] text-white shadow-[0_4px_12px_rgba(108,29,201,0.28)]'
                    : 'text-[#9298A7] group-hover:bg-[#F6F1FF] group-hover:text-[#6C1DC9]'
                }`}>
                  {item.icon}
                </span>
                <span className={`max-w-full truncate leading-none ${active ? "font-extrabold text-[#53169D]" : ""}`}>{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

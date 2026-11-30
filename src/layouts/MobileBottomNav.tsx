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
      route: null,
      icon: <MoreHorizontal className={icon} strokeWidth={2.1} />,
      onPress: () => window.dispatchEvent(new CustomEvent('yuku:open-menu')),
    },
    { label: 'Profil', route: profileRoute, icon: <User className={icon} strokeWidth={2.1} />, onPress: openProfile },
  ];

  const navShell =
    'yuku-app-bottom-nav md:hidden fixed inset-x-0 bottom-0 z-50 w-full max-w-none rounded-none border-0 border-t border-[#E9DFFF] bg-[#FBF8FF] px-2 pt-1.5 pb-[calc(env(safe-area-inset-bottom)+6px)] shadow-[0_-3px_14px_rgba(79,22,157,0.07)]';

  if (isAuthLoading) {
    return (
      <nav aria-hidden="true" className={navShell}>
        <div className="grid min-h-[48px] grid-cols-5" />
      </nav>
    );
  }

  return (
    <nav aria-label="Navigasi utama YUKU" className={navShell}>
      <ul className="mx-auto grid w-full max-w-xl grid-cols-5 gap-1">
        {items.map((item) => {
          const active =
            item.route !== null &&
            (currentPath === item.route ||
              (item.route !== '/' && currentPath.startsWith(item.route)));

          return (
            <li key={item.label} className="min-w-0">
              <button
                type="button"
                aria-label={item.label === 'Menu' ? 'Buka menu lainnya' : item.label}
                onClick={item.onPress}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex min-h-[50px] w-full flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1 text-[10px] sm:text-[11px] font-semibold transition-colors duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] focus-visible:ring-offset-1 ${
                  active
                    ? 'bg-[#EEE5FF] text-[#4F169D]'
                    : 'text-[#81758E] hover:bg-[#F6F1FF] hover:text-[#8B5CF6]'
                }`}
              >
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-200 ${
                  active
                    ? 'bg-[#661EC8] text-white shadow-[0_3px_9px_rgba(79,22,157,0.20)]'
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

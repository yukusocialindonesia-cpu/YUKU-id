import React from 'react';
import { createPortal } from 'react-dom';
import { YukuIcon } from '../components/common/YukuIcon';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';

interface MobileBottomNavProps {
  currentPath: string;
  onNavigate: (path: AppRoute) => void;
  isNativeApp?: boolean;
}

/**
 * Navigasi utama ringkas: layanan dan komunitas selalu terlihat.
 * Akses akun/ruang kerja mengikuti capability pengguna; tidak ada menu drawer.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ currentPath, onNavigate, isNativeApp = false }) => {
  const { user, role, adminAccess, isAuthLoading } = useAuth();
  const loggedIn = Boolean(user);
  const adminWorkspaceAvailable = Boolean(adminAccess && (adminAccess.isSuperAdmin || adminAccess.permissions.length > 0));
  const adminBookingAvailable = Boolean(adminAccess && (adminAccess.isSuperAdmin || adminAccess.permissions.includes('booking')));

  const items = [
    { label: 'Beranda', route: '/' as AppRoute, icon: <YukuIcon name="home" className="block h-5 w-5 shrink-0" variant="plain" /> },
    { label: isNativeApp ? 'Cari Teman' : 'Teman', route: '/talent' as AppRoute, icon: <YukuIcon name="explore" className="block h-5 w-5 shrink-0" variant="plain" /> },
    { label: 'Komunitas', route: '/komunitas' as AppRoute, icon: <YukuIcon name="friends" className="block h-5 w-5 shrink-0" variant="plain" /> },
    ...(loggedIn
      ? [adminWorkspaceAvailable
          ? { label: adminBookingAvailable ? 'Kelola' : 'Panel', route: (adminBookingAvailable ? '/admin/pesanan' : '/admin') as AppRoute, icon: <YukuIcon name="booking" className="block h-5 w-5 shrink-0" variant="plain" /> }
          : { label: 'Pesanan', route: '/riwayat-booking' as AppRoute, icon: <YukuIcon name="booking" className="block h-5 w-5 shrink-0" variant="plain" /> }]
      : [{ label: 'Cara Kerja', route: '/cara-kerja' as AppRoute, icon: <YukuIcon name="info" className="block h-5 w-5 shrink-0" variant="plain" /> }]),
    { label: loggedIn ? 'Profil' : 'Masuk', route: loggedIn ? '/profil-saya' as AppRoute : '/login' as AppRoute, icon: <YukuIcon name="profile" className="block h-5 w-5 shrink-0" variant="plain" /> },
  ];

  const navShell = isNativeApp
    ? 'yuku-app-bottom-nav relative isolate fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+4px)] z-50 mx-auto w-auto max-w-xl rounded-[19px] border border-[#E7E7EB] bg-white shadow-[0_6px_18px_rgba(65,31,97,0.12),inset_0_1px_0_rgba(255,255,255,1)] px-1.5 py-0.5'
    : 'yuku-app-bottom-nav relative isolate lg:hidden fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+4px)] z-50 mx-auto w-auto max-w-xl rounded-[19px] border border-[#E7E7EB] bg-white shadow-[0_6px_18px_rgba(65,31,97,0.12),inset_0_1px_0_rgba(255,255,255,1)] px-1.5 py-0.5';

  if (isAuthLoading) {
    return createPortal(
      <nav aria-hidden="true" className={navShell}>
        <div className="grid min-h-[48px] grid-cols-5" />
      </nav>,
      document.body,
    );
  }

  return createPortal(
    <nav aria-label="Navigasi utama YUKU" className={navShell} aria-busy={isAuthLoading}>
      <ul className="mx-auto grid w-full max-w-xl grid-cols-5 gap-1">
        {items.map((item) => {
          const active = currentPath === item.route || (item.route !== '/' && currentPath.startsWith(item.route));
          return (
            <li key={item.label} className="min-w-0">
              <button
                type="button"
                aria-label={item.label}
                onClick={() => onNavigate(item.route)}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex min-h-[42px] w-full flex-col items-center justify-center gap-0.5 rounded-[15px] px-0.5 py-1 text-[10px] sm:text-[11px] font-semibold transition-colors duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0] focus-visible:ring-offset-1 ${
                  active ? 'bg-[#F2EEF7] text-[#4F129B]' : 'text-[#77747F] hover:bg-[#F7F7F8] hover:text-[#4F129B]'
                }`}
              >
                <span className={`flex h-6 w-6 items-center justify-center ${active ? 'text-[#6819C8]' : 'text-[#77747F]'}`}>{item.icon}</span>
                <span className={`max-w-full truncate leading-none ${active ? 'font-extrabold tracking-[0.01em] text-[#4F129B]' : ''}`}>{item.label}</span>
                <span aria-hidden="true" className={`h-[3px] rounded-full ${active ? 'mt-0.5 w-3 bg-[#6819C8]' : 'mt-0.5 w-0 bg-transparent'}`} />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>,
    document.body,
  );
};

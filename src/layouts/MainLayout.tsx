import React from 'react';
import { Capacitor } from '@capacitor/core';
import { UserRound } from 'lucide-react';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { MobileBottomNav } from './MobileBottomNav';
import { SafetyPledgeBanner } from '../components/common/SafetyPledgeBanner';
import { BrandLogo } from '../components/common/BrandLogo';
import { NotificationBell } from '../components/common/NotificationBell';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';

interface MainLayoutProps {
  currentPath: string;
  onNavigate: (path: AppRoute) => void;
  children: React.ReactNode;
}

const HIDE_BOTTOM_NAV: string[] = [
  '/talent/:id',
  '/jasa-profesional/:id',
  '/daftar-jasa-profesional',
  '/verifikasi-ktp',
  '/login',
  '/register',
  '/lupa-sandi',
  '/reset-sandi',
  '/ganti-sandi',
  '/aktivasi-admin',
];

/**
 * Layout utama. TIDAK memeriksa auth sendiri:
 * status login/role diambil oleh <Navbar> dan <MobileBottomNav> dari useAuth() (AuthContext).
 * <Navbar> adalah satu-satunya <header> di seluruh aplikasi.
 */
export const MainLayout: React.FC<MainLayoutProps> = ({ currentPath, onNavigate, children }) => {
  // Use both Capacitor runtime detection and the early boot marker. This avoids
  // rendering a website-style mobile header if the native bridge initializes late.
  const isNativeApp = Capacitor.isNativePlatform()
    || Capacitor.getPlatform() === 'android'
    || Capacitor.getPlatform() === 'ios'
    || (typeof document !== 'undefined' && document.documentElement.classList.contains('native-app'));
  const showBottomNav = !HIDE_BOTTOM_NAV.some((route) => {
    if (route.endsWith('/:id')) return currentPath.startsWith(route.slice(0, -4));
    return currentPath === route;
  });
  const { user, role, accessSnapshot } = useAuth();
  const mobileProfileRoute: AppRoute = role === 'admin' ? '/admin' : accessSnapshot?.capabilities.customer.available ? '/profil-saya' : role === 'talent' ? '/dashboard-talent' : '/login';

  return (
    <div
      className={`yuku-app-shell min-h-screen flex flex-col bg-transparent text-[#24133D] ${
        showBottomNav ? 'pb-[calc(76px+env(safe-area-inset-bottom))] md:pb-0' : ''
      }`}
    >
      {/* Header desktop */}
      <div className="hidden md:block">
        <Navbar currentPath={currentPath} onNavigate={onNavigate} />
      </div>

      {/* Header mobile hanya untuk web. Aplikasi native tidak merender header sama sekali. */}
      {!isNativeApp && (
        <header className="yuku-app-header md:hidden sticky top-0 z-40 border-b border-[#E9DFFF] bg-[#FBF8FF]/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md">
          <div className="flex h-[54px] items-center justify-between">
            <BrandLogo size="md" showTagline={false} className="[&>img]:h-9" onClick={() => onNavigate('/')} />
            <div className="flex items-center gap-2">
              {user && <NotificationBell userId={user.id} userRole={role} onNavigate={onNavigate} />}
              <button type="button" aria-label="Buka profil" onClick={() => onNavigate(mobileProfileRoute)} className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E9DFFF] bg-white text-[#661EC8] shadow-sm active:scale-95">
                <UserRound className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>
      )}

      <main className="flex-1">{children}</main>

      {currentPath !== '/' && <SafetyPledgeBanner />}

      <div className="hidden md:block"><Footer onNavigate={onNavigate} /></div>

      {showBottomNav && <MobileBottomNav currentPath={currentPath} onNavigate={onNavigate} />}
    </div>
  );
};

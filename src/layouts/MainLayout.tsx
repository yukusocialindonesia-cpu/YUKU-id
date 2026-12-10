import React, { useEffect } from 'react';
import { Menu as MenuIcon } from 'lucide-react';
import { Capacitor, registerPlugin } from '@capacitor/core';

interface YukuSystemBarsPlugin {
  setRouteMode(options: { home: boolean }): Promise<void>;
}

const YukuSystemBars = registerPlugin<YukuSystemBarsPlugin>('YukuSystemBars');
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
    if (route.endsWith('/:id')) {
      const detailBasePath = route.slice(0, -4);
      // Hide only on a detail URL (for example /talent/123), never on its listing page (/talent).
      return currentPath.startsWith(`${detailBasePath}/`);
    }
    return currentPath === route;
  });
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;

    // One native owner controls the status-bar surface and icon contrast.
    // The legacy StatusBar plugin remains responsible only for the existing
    // home/non-home WebView geometry; it no longer paints the bar background.
    const isHome = currentPath === '/';
    void (async () => {
      const { StatusBar, Style } = await import('@capacitor/status-bar');
      await StatusBar.setOverlaysWebView({ overlay: isHome });
      await YukuSystemBars.setRouteMode({ home: isHome });
      await StatusBar.setStyle({ style: isHome ? Style.Light : Style.Dark });
    })().catch((error) => {
      console.warn('YUKU: pengaturan system bar native gagal.', error);
    });
  }, [currentPath]);

  const { user, role } = useAuth();

  return (
    <div
      className={`yuku-app-shell min-h-screen flex flex-col bg-transparent text-[#24212A] ${
        showBottomNav ? 'pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-0' : ''
      }`}
    >
      {/* Header desktop */}
      <div className="hidden lg:block">
        <Navbar currentPath={currentPath} onNavigate={onNavigate} />
      </div>

      {/* Header mobile hanya untuk web. Aplikasi native tidak merender header sama sekali. */}
      {!isNativeApp && currentPath !== '/' && currentPath !== '/talent' && (
        <header className="yuku-app-header lg:hidden sticky top-0 z-40 border-b border-[#ECECEF] bg-white px-4 pt-[env(safe-area-inset-top)]">
          <div className="flex h-[54px] items-center justify-between gap-2">
            <BrandLogo size="md" showTagline={false} className="[&>img]:h-[40px] min-[390px]:[&>img]:h-[44px] min-[431px]:[&>img]:h-[46px]" onClick={() => onNavigate('/')} />
            <div className="flex items-center gap-2">
              {user && <NotificationBell userId={user.id} userRole={role} onNavigate={onNavigate} />}
              {showBottomNav && (
                <button
                  type="button"
                  aria-label="Buka menu YUKU"
                  aria-haspopup="dialog"
                  onClick={() => window.dispatchEvent(new Event('yuku:open-mobile-menu'))}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E7E7EB] bg-white text-[#6819C8] shadow-sm transition-colors hover:bg-[#F7F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0]"
                >
                  <MenuIcon className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      <main className="flex-1">
        {children}
        {currentPath !== '/' && <SafetyPledgeBanner />}
      </main>

      <div className="hidden lg:block"><Footer onNavigate={onNavigate} /></div>

      {showBottomNav && <MobileBottomNav currentPath={currentPath} onNavigate={onNavigate} isNativeApp={isNativeApp} />}
    </div>
  );
};

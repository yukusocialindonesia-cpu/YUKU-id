import React, { useEffect, useState } from 'react';
import { Capacitor, SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { Keyboard, KeyboardResize } from '@capacitor/keyboard';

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
 * Layout utama. Status login/role dibaca dari AuthContext oleh komponen navigasi.
 * Navbar menangani desktop dan rute mobile non-Beranda; HomePage memiliki
 * header overlay khusus untuk Beranda mobile agar guest/login tetap identik.
 */
export const MainLayout: React.FC<MainLayoutProps> = ({ currentPath, onNavigate, children }) => {
  // Use both Capacitor runtime detection and the early boot marker. This avoids
  // rendering a website-style mobile header if the native bridge initializes late.
  const isNativeApp = Capacitor.isNativePlatform()
    || Capacitor.getPlatform() === 'android'
    || Capacitor.getPlatform() === 'ios'
    || (typeof document !== 'undefined' && document.documentElement.classList.contains('native-app'));
  const [viewportWidth, setViewportWidth] = useState(() => typeof window !== 'undefined' ? window.innerWidth : 0);

  useEffect(() => {
    const updateViewportWidth = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', updateViewportWidth, { passive: true });
    return () => window.removeEventListener('resize', updateViewportWidth);
  }, []);

  const showDesktopNavbar = !isNativeApp && viewportWidth >= 1024;
  const showTabletNavbar = !isNativeApp && viewportWidth >= 768 && viewportWidth < 1024
    && (currentPath === '/' || currentPath === '/talent');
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

    // The Home search field should open the IME without resizing the Android
    // WebView and shifting the entire Home layout. Other routes retain the
    // normal native resize behavior so their forms remain keyboard-aware.
    const mode = currentPath === '/' ? KeyboardResize.None : KeyboardResize.Native;
    void Keyboard.setResizeMode({ mode }).catch((error) => {
      console.warn('YUKU: mode resize keyboard gagal diperbarui.', error);
    });
  }, [currentPath]);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;

    // All native route top surfaces are white, so keep dark status-bar icons
    // consistently. Capacitor remains the sole owner of WindowInsets delivery.
    void SystemBars.setStyle({
      style: SystemBarsStyle.Light,
      bar: SystemBarType.StatusBar,
    }).catch((error) => {
      console.warn('YUKU: gaya status bar native gagal diperbarui.', error);
    });
  }, [currentPath]);

  const { user, role, isAuthLoading } = useAuth();

  return (
    <div
      className={`yuku-app-shell min-h-screen flex w-full min-w-0 flex-col bg-transparent text-[#24212A] ${
        showBottomNav ? 'pb-[calc(76px+env(safe-area-inset-bottom))] lg:pb-0' : ''
      }`}
    >
      {/* Render only the header that is visible. A CSS-hidden Navbar still mounts
          its notification Realtime subscription, so native/phone layouts must not mount it. */}
      {showDesktopNavbar && (
        <div className={currentPath === '/' ? 'yuku-home-desktop-header' : undefined}>
          <Navbar currentPath={currentPath} onNavigate={onNavigate} />
        </div>
      )}

      {/* Beranda dan Jelajah memakai header khusus di HP. Pada tablet web (768–1023px),
          header khusus tersebut berhenti tampil sebelum Navbar desktop aktif. Tampilkan
          Navbar versi ringkas di rentang tablet agar identitas dan akses menu tidak hilang. */}
      {showTabletNavbar && (
        <Navbar currentPath={currentPath} onNavigate={onNavigate} />
      )}

      {/* Header mobile hanya untuk web. Aplikasi native tidak merender header sama sekali. */}
      {!isNativeApp && currentPath !== '/' && currentPath !== '/talent' && !currentPath.startsWith('/talent/') && (
        <header className="yuku-app-header lg:hidden sticky top-0 z-40 border-b border-[#ECECEF] bg-white px-4 pt-[env(safe-area-inset-top)]">
          <div className="flex h-[54px] items-center justify-between gap-2">
            <BrandLogo size="md" showTagline={false} className="[&>img]:h-[40px] min-[390px]:[&>img]:h-[44px] min-[431px]:[&>img]:h-[46px]" onClick={() => onNavigate('/')} />
            <div className="flex items-center gap-2">
              {!isAuthLoading && user && <NotificationBell key={user.id} userId={user.id} userRole={role} onNavigate={onNavigate} />}

            </div>
          </div>
        </header>
      )}

      <main className="min-w-0 w-full flex-1">
        {children}
        {!isAuthLoading && role !== 'customer' && currentPath !== '/' && !(isNativeApp && (currentPath === '/dashboard-talent' || currentPath === '/profil-talent')) && (
          <div className={currentPath === '/dashboard-talent' || currentPath === '/profil-talent' ? 'yuku-talent-dashboard-safety-banner' : undefined}>
            <SafetyPledgeBanner />
          </div>
        )}
      </main>

      {/* Footer lengkap hanya untuk desktop; web HP memakai tautan Download di menu agar konten tidak tertutup footer panjang. */}
      <div className="hidden lg:block"><Footer onNavigate={onNavigate} /></div>

      {showBottomNav && <MobileBottomNav currentPath={currentPath} onNavigate={onNavigate} isNativeApp={isNativeApp} />}
    </div>
  );
};

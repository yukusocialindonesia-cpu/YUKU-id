import React from 'react';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { MobileBottomNav } from './MobileBottomNav';
import { SafetyPledgeBanner } from '../components/common/SafetyPledgeBanner';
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
  const showBottomNav = !HIDE_BOTTOM_NAV.includes(currentPath);

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#F6F1FF] text-[#24133D] ${
        showBottomNav ? 'pb-[calc(104px+env(safe-area-inset-bottom))] md:pb-0' : ''
      }`}
    >
      {/* Header fixed di HP; spacer menjaga konten tidak tertutup. Desktop tetap sticky. */}
      <Navbar currentPath={currentPath} onNavigate={onNavigate} />
      <div aria-hidden="true" className="h-[calc(3.5rem+env(safe-area-inset-top))] min-[376px]:h-[calc(3.5rem+env(safe-area-inset-top))] min-[431px]:h-[calc(3.75rem+env(safe-area-inset-top))] lg:h-[calc(4rem+env(safe-area-inset-top))] xl:hidden" />

      <main className="flex-1">{children}</main>

      {currentPath !== '/' && <SafetyPledgeBanner />}

      <div className={currentPath === '/' ? 'hidden md:block' : ''}><Footer onNavigate={onNavigate} /></div>

      {showBottomNav && <MobileBottomNav currentPath={currentPath} onNavigate={onNavigate} />}
    </div>
  );
};

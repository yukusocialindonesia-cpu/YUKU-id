/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from 'react';
import { MainLayout } from './layouts/MainLayout';
import { HomePage } from './pages/HomePage';

// Load secondary routes only when a visitor opens them. Keep the homepage eager
// so the first screen remains available without an additional route-chunk request.
type BookingHistoryBoundaryState = { hasError: boolean };

class BookingHistoryErrorBoundary extends React.Component<React.PropsWithChildren, BookingHistoryBoundaryState> {
  state: BookingHistoryBoundaryState = { hasError: false };

  static getDerivedStateFromError(): BookingHistoryBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('YUKU: halaman Riwayat Booking gagal dirender.', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="mx-auto my-6 w-full max-w-3xl rounded-2xl border border-rose-200 bg-white p-5 text-slate-800 shadow-sm" role="alert">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-rose-50 p-2 text-rose-600"><span aria-hidden="true">!</span></div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-bold">Riwayat Booking belum dapat ditampilkan</h1>
              <p className="mt-1 text-sm text-slate-600">Halaman mengalami kendala saat menampilkan data. Sesi dan data booking Anda tidak dihapus.</p>
              <button type="button" onClick={() => window.location.reload()} className="mt-4 min-h-11 rounded-xl bg-[#53169D] px-4 py-2 text-sm font-bold text-white">Muat ulang halaman</button>
            </div>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}

const ProfessionalServicesPage = lazy(() => import('./pages/ProfessionalServicesPage').then((module) => ({ default: module.ProfessionalServicesPage })));
const ProfessionalProviderProfilePage = lazy(() => import('./pages/ProfessionalProviderProfilePage').then((module) => ({ default: module.ProfessionalProviderProfilePage })));
const ProfessionalServiceApplicationPage = lazy(() => import('./pages/ProfessionalServiceApplicationPage').then((module) => ({ default: module.ProfessionalServiceApplicationPage })));
const MerchantPartnerPage = lazy(() => import('./pages/MerchantPartnerPage').then((module) => ({ default: module.MerchantPartnerPage })));
const AdminMerchantReviewPage = lazy(() => import('./pages/AdminMerchantReviewPage').then((module) => ({ default: module.AdminMerchantReviewPage })));
const MerchantCenterPage = lazy(() => import('./pages/MerchantCenterPage').then((module) => ({ default: module.MerchantCenterPage })));
const AdminProfessionalServicesPage = lazy(() => import('./pages/AdminProfessionalServicesPage').then((module) => ({ default: module.AdminProfessionalServicesPage })));
const CommunityPage = lazy(() => import('./pages/CommunityPage').then((module) => ({ default: module.CommunityPage })));
const BrowseTalentPage = lazy(() => import('./pages/BrowseTalentPage').then((module) => ({ default: module.BrowseTalentPage })));
const TalentDetailPage = lazy(() => import('./pages/TalentDetailPage').then((module) => ({ default: module.TalentDetailPage })));
const HowItWorksPage = lazy(() => import('./pages/HowItWorksPage').then((module) => ({ default: module.HowItWorksPage })));
const BecomeTalentPage = lazy(() => import('./pages/BecomeTalentPage').then((module) => ({ default: module.BecomeTalentPage })));
const AboutPage = lazy(() => import('./pages/AboutPage').then((module) => ({ default: module.AboutPage })));
const FaqPage = lazy(() => import('./pages/FaqPage').then((module) => ({ default: module.FaqPage })));
const HelpCenterPage = lazy(() => import('./pages/HelpCenterPage').then((module) => ({ default: module.HelpCenterPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((module) => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((module) => ({ default: module.RegisterPage })));
const TermsPage = lazy(() => import('./pages/TermsPage').then((module) => ({ default: module.TermsPage })));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage').then((module) => ({ default: module.PrivacyPolicyPage })));
const BookingHistoryPage = lazy(() => import('./pages/BookingHistoryPage').then((module) => ({ default: module.BookingHistoryPage })));
const CustomerProfilePage = lazy(() => import('./pages/CustomerProfilePage').then((module) => ({ default: module.CustomerProfilePage })));
const TalentDashboardPage = lazy(() => import('./pages/TalentDashboardPage').then((module) => ({ default: module.TalentDashboardPage })));
const TalentApplicationStatusPage = lazy(() => import('./pages/TalentApplicationStatusPage').then((module) => ({ default: module.TalentApplicationStatusPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((module) => ({ default: module.AdminPage })));
const VerifyKtpPage = lazy(() => import('./pages/VerifyKtpPage').then((module) => ({ default: module.VerifyKtpPage })));
const ChangePasswordPage = lazy(() => import('./pages/ChangePasswordPage').then((module) => ({ default: module.ChangePasswordPage })));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage').then((module) => ({ default: module.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage').then((module) => ({ default: module.ResetPasswordPage })));
const AdminInviteSetupPage = lazy(() => import('./pages/AdminInviteSetupPage').then((module) => ({ default: module.AdminInviteSetupPage })));
import { AppRoute } from './types/navigation';
import { supabase } from './lib/supabase';
import { useAuth } from './contexts/AuthContext';

export default function App() {
  const { user, role, isAuthLoading } = useAuth();
  const [currentPath, setCurrentPath] = useState<AppRoute>(() => {
    const pathname = window.location.pathname;
    const inviteParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (pathname === '/aktivasi-admin' || inviteParams.get('type') === 'invite') return '/aktivasi-admin';
    if (pathname === '/talent') return '/talent';
    if (pathname === '/jasa-profesional') return '/jasa-profesional';
    if (pathname === '/daftar-jasa-profesional') return '/daftar-jasa-profesional';
    if (pathname.startsWith('/jasa-profesional/')) return '/jasa-profesional/:id';
    if (pathname === '/komunitas') return '/komunitas';
    if (pathname.startsWith('/talent/')) return '/talent/:id';
    if (pathname === '/cara-kerja') return '/cara-kerja';
    if (pathname === '/daftar-talent') return '/daftar-talent';
    if (pathname === '/merchant-center') return '/merchant-center';
    if (pathname === '/merchant-partner') return '/merchant-partner';
    if (pathname === '/admin/merchant-partners') return '/admin/merchant-partners';
    if (pathname === '/dashboard-talent') return '/dashboard-talent';
    if (pathname === '/profil-talent') return '/profil-talent';
    if (pathname === '/status-pendaftaran-talent') return '/status-pendaftaran-talent';
    if (pathname === '/riwayat-booking') return '/riwayat-booking';
    if (pathname === '/profil-saya') return '/profil-saya';
    if (pathname === '/admin/jasa-profesional') return '/admin/jasa-profesional';
    if (pathname === '/admin') return '/admin';
    if (pathname === '/tentang') return '/tentang';
    if (pathname === '/faq') return '/faq';
    if (pathname === '/bantuan') return '/bantuan';
    if (pathname === '/login') return '/login';
    if (pathname === '/register') return '/register';
    if (pathname === '/ganti-sandi') return '/ganti-sandi';
    if (pathname === '/lupa-sandi') return '/lupa-sandi';
    if (pathname === '/reset-sandi') return '/reset-sandi';
    if (pathname === '/verifikasi-ktp') return '/verifikasi-ktp';
    if (pathname === '/syarat-ketentuan') return '/syarat-ketentuan';
    if (pathname === '/kebijakan-privasi') return '/kebijakan-privasi';
    return '/';
  });
  const [activeTalentId, setActiveTalentId] = useState<string>('');
  const [keepBrowseMounted, setKeepBrowseMounted] = useState<boolean>(() => currentPath === '/talent');
  const talentScrollYRef = useRef(0);
  const previousPathRef = useRef<AppRoute>(currentPath);
  const [activeProfessionalProviderId, setActiveProfessionalProviderId] = useState<string>('');
  const [initialActivityFilter, setInitialActivityFilter] = useState<string>('all');
  const [initialCityFilter, setInitialCityFilter] = useState<string>('Semua Kota');
  const [initialModeFilter, setInitialModeFilter] = useState<string>('all');
  const [initialSearchFilter, setInitialSearchFilter] = useState<string>('');
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);

  // Parse path and params from current location
  const parseCurrentLocation = useCallback(() => {
    const pathname = window.location.pathname;
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const searchParams = new URLSearchParams(window.location.search);

    const act = searchParams.get('activity') || 'all';
    const city = searchParams.get('city') || 'Semua Kota';
    const mode = searchParams.get('mode') || 'all';
    setInitialSearchFilter(searchParams.get('search') || '');
    setInitialActivityFilter(act);
    setInitialCityFilter(city);
    setInitialModeFilter(mode === 'online' || mode === 'offline' ? mode : 'all');

    if (pathname === '/aktivasi-admin' || hashParams.get('type') === 'invite') {
      setCurrentPath('/aktivasi-admin');
    } else if (pathname === '/' || pathname === '') {
      setCurrentPath('/');
    } else if (pathname === '/komunitas') {
      setCurrentPath('/komunitas');
    } else if (pathname === '/talent') {
      setCurrentPath('/talent');
    } else if (pathname === '/jasa-profesional') {
      setCurrentPath('/jasa-profesional');
    } else if (pathname === '/daftar-jasa-profesional') {
      setCurrentPath('/daftar-jasa-profesional');
    } else if (pathname.startsWith('/jasa-profesional/')) {
      const id = pathname.replace('/jasa-profesional/', '');
      setActiveProfessionalProviderId(id || '');
      setCurrentPath('/jasa-profesional/:id');
    } else if (pathname.startsWith('/talent/')) {
      const id = pathname.replace('/talent/', '');
      setActiveTalentId(id || '');
      setCurrentPath('/talent/:id');
    } else if (pathname === '/cara-kerja') {
      setCurrentPath('/cara-kerja');
    } else if (pathname === '/daftar-talent') {
      setCurrentPath('/daftar-talent');
    } else if (pathname === '/merchant-center') {
      setCurrentPath('/merchant-center');
    } else if (pathname === '/merchant-partner') {
      setCurrentPath('/merchant-partner');
    } else if (pathname === '/admin/merchant-partners') {
      setCurrentPath('/admin/merchant-partners');
    } else if (pathname === '/dashboard-talent') {
      setCurrentPath('/dashboard-talent');
    } else if (pathname === '/profil-talent') {
      setCurrentPath('/profil-talent');
    } else if (pathname === '/status-pendaftaran-talent') {
      setCurrentPath('/status-pendaftaran-talent');
    } else if (pathname === '/riwayat-booking') {
      setCurrentPath('/riwayat-booking');
    } else if (pathname === '/profil-saya') {
      setCurrentPath('/profil-saya');
    } else if (pathname === '/admin/jasa-profesional') {
      setCurrentPath('/admin/jasa-profesional');
    } else if (pathname === '/admin') {
      setCurrentPath('/admin');
    } else if (pathname === '/tentang') {
      setCurrentPath('/tentang');
    } else if (pathname === '/faq') {
      setCurrentPath('/faq');
    } else if (pathname === '/bantuan') {
      setCurrentPath('/bantuan');
    } else if (pathname === '/login') {
      setCurrentPath('/login');
    } else if (pathname === '/register') {
      setCurrentPath('/register');
    } else if (pathname === '/ganti-sandi') {
      setCurrentPath('/ganti-sandi');
    } else if (pathname === '/lupa-sandi') {
      setCurrentPath('/lupa-sandi');
    } else if (pathname === '/reset-sandi') {
      setCurrentPath('/reset-sandi');
    } else if (pathname === '/verifikasi-ktp') {
      setCurrentPath('/verifikasi-ktp');
    } else if (pathname === '/syarat-ketentuan') {
      setCurrentPath('/syarat-ketentuan');
    } else if (pathname === '/kebijakan-privasi') {
      setCurrentPath('/kebijakan-privasi');
    } else {
      setCurrentPath('/');
    }
  }, []);

  useEffect(() => {
    parseCurrentLocation();

    const handlePopState = () => {
      parseCurrentLocation();
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
    });

    window.addEventListener('popstate', handlePopState);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener('popstate', handlePopState);
    };
  }, [parseCurrentLocation]);

  // Jika Admin yang masih memiliki sesi menekan Back ke /login, jangan tampilkan form login.
  // Ganti entri riwayat agar tombol Back tidak mengembalikan Admin ke halaman login.
  useEffect(() => {
    if (currentPath !== '/login' || isAuthLoading || !user || role !== 'admin') return;

    window.history.replaceState(null, '', '/admin');
    setCurrentPath('/admin');
  }, [currentPath, isAuthLoading, user, role]);

  // Restore Jelajah's exact scroll position when returning from a Talent profile.
  // Enter Talent detail at the top immediately, regardless of whether it was opened
  // from Beranda or from a scrolled Jelajah list, so its header starts consistently.
  useEffect(() => {
    const previousPath = previousPathRef.current;
    if (previousPath === '/talent/:id' && currentPath === '/talent') {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => window.scrollTo({ top: talentScrollYRef.current, behavior: 'auto' }));
      });
    } else if (previousPath !== currentPath) {
      const enteringTalentDetail = currentPath === '/talent/:id';
      window.scrollTo({ top: 0, behavior: enteringTalentDetail ? 'auto' : 'smooth' });
    }
    previousPathRef.current = currentPath;
    // Keep Jelajah mounted after its first visit so returning from Beranda
    // does not recreate the page or repeat its initial data-loading cycle.
    if (currentPath === '/talent') setKeepBrowseMounted(true);
  }, [currentPath]);

  // Login sukses mengganti entri /login, bukan menambahkannya ke riwayat browser.
  const handleLoginSuccessNavigate = (path: AppRoute) => {
    window.history.replaceState(null, '', path);
    setCurrentPath(path);
  };

  // Navigate handler with browser history synchronization
  const handleNavigate = (path: AppRoute, params?: Record<string, string>) => {
    if (currentPath === '/talent' && path === '/talent/:id') {
      talentScrollYRef.current = window.scrollY;
    }
    let targetUrl = path as string;

    if (path === '/jasa-profesional/:id') {
      const id = params?.id || activeProfessionalProviderId;
      setActiveProfessionalProviderId(id);
      targetUrl = `/jasa-profesional/${id}`;
    } else if (path === '/talent/:id') {
      const id = params?.id || activeTalentId;
      setActiveTalentId(id);
      targetUrl = `/talent/${id}`;
    } else if (path === '/talent') {
      // Every new Jelajah entry starts from the requested filters, or clean defaults.
      // This prevents a previous search from leaking into unrelated "Cari Companion" actions.
      const returningFromTalentDetail = currentPath === '/talent/:id';
      const activity = params?.activity || (returningFromTalentDetail ? initialActivityFilter : 'all');
      const city = params?.city || (returningFromTalentDetail ? initialCityFilter : 'Semua Kota');
      const requestedMode = params?.mode;
      const mode = requestedMode === 'online' || requestedMode === 'offline'
        ? requestedMode
        : returningFromTalentDetail ? initialModeFilter : 'all';
      setInitialActivityFilter(activity);
      setInitialCityFilter(city);
      setInitialModeFilter(mode);
      const search = params?.search?.trim() || '';
      setInitialSearchFilter(search);

      const qs = new URLSearchParams();
      if (activity !== 'all') qs.set('activity', activity);
      if (city !== 'Semua Kota') qs.set('city', city);
      if (mode !== 'all') qs.set('mode', mode);
      if (params?.search?.trim()) qs.set('search', params.search.trim());
      const queryString = qs.toString();
      targetUrl = queryString ? `/talent?${queryString}` : '/talent';
    }

    try {
      window.history.pushState(null, '', targetUrl);
    } catch {
      // Fallback if environment restricts history state
    }

    setCurrentPath(path);
  };

  // Render appropriate page view
  const renderCurrentPage = () => {
    // Tunggu pemulihan sesi selesai agar halaman login tidak sempat berkedip.
    if (currentPath === '/login' && isAuthLoading) {
      return (
        <div className="flex min-h-[40vh] items-center justify-center px-4" role="status" aria-live="polite">
          <span className="text-sm font-medium text-slate-500">Memeriksa sesi akun...</span>
        </div>
      );
    }
    // Pengalihan dilakukan oleh effect di atas; jangan render form login untuk Admin aktif.
    if (currentPath === '/login' && user && role === 'admin') return null;

    switch (currentPath) {
      case '/':
      case '/talent':
        return null;
      case '/jasa-profesional':
        return <ProfessionalServicesPage onNavigate={handleNavigate} />;
      case '/daftar-jasa-profesional':
        return <ProfessionalServiceApplicationPage onNavigate={handleNavigate} />;
      case '/jasa-profesional/:id':
        return <ProfessionalProviderProfilePage providerId={activeProfessionalProviderId} onNavigate={handleNavigate} />;
      case '/komunitas':
        return <CommunityPage onNavigate={handleNavigate} />;
      case '/talent/:id':
        return <TalentDetailPage talentId={activeTalentId} onNavigate={handleNavigate} />;
      case '/cara-kerja':
        return <HowItWorksPage onNavigate={handleNavigate} />;
      case '/daftar-talent':
        return <BecomeTalentPage onNavigate={handleNavigate} />;
      case '/merchant-center':
        return <MerchantCenterPage onNavigate={handleNavigate} />;
      case '/merchant-partner':
        return <MerchantPartnerPage onNavigate={handleNavigate} />;
      case '/admin/merchant-partners':
        return <AdminMerchantReviewPage onNavigate={handleNavigate} />;
      case '/dashboard-talent':
        return <TalentDashboardPage onNavigate={handleNavigate} />;
      case '/profil-talent':
        return <TalentDashboardPage initialTab="profile" onNavigate={handleNavigate} />;
      case '/status-pendaftaran-talent':
        return <TalentApplicationStatusPage onNavigate={handleNavigate} />;
      case '/riwayat-booking':
        return <BookingHistoryErrorBoundary><BookingHistoryPage onNavigate={handleNavigate} /></BookingHistoryErrorBoundary>;
      case '/profil-saya':
        return <CustomerProfilePage onNavigate={handleNavigate} />;
      case '/admin/jasa-profesional':
        return <AdminProfessionalServicesPage onNavigate={handleNavigate} />;
      case '/admin':
        return <AdminPage onNavigate={handleNavigate} />;
      case '/tentang':
        return <AboutPage onNavigate={handleNavigate} />;
      case '/faq':
        return <FaqPage onNavigate={handleNavigate} />;
      case '/bantuan':
        return <HelpCenterPage onNavigate={handleNavigate} />;
      case '/login':
        return <LoginPage onNavigate={handleNavigate} onLoginSuccessNavigate={handleLoginSuccessNavigate} />;
      case '/register':
        return <RegisterPage onNavigate={handleNavigate} />;
      case '/ganti-sandi':
        return <ChangePasswordPage onNavigate={handleNavigate} />;
      case '/lupa-sandi':
        return <ForgotPasswordPage onNavigate={handleNavigate} />;
      case '/aktivasi-admin':
        return <AdminInviteSetupPage onNavigate={handleNavigate} />;
      case '/reset-sandi':
        return (
          <ResetPasswordPage
            onNavigate={handleNavigate}
            initialRecoveryActive={isPasswordRecovery}
          />
        );
      case '/verifikasi-ktp':
        return <VerifyKtpPage onNavigate={handleNavigate} />;
      case '/syarat-ketentuan':
        return <TermsPage />;
      case '/kebijakan-privasi':
        return <PrivacyPolicyPage />;
      default:
        return <HomePage onNavigate={handleNavigate} />;
    }
  };

  return (
    <MainLayout currentPath={currentPath} onNavigate={handleNavigate}>
      <Suspense
        fallback={
          <div className="flex min-h-[40vh] items-center justify-center px-4" role="status" aria-live="polite">
            <span className="text-sm font-medium text-slate-500">Memuat halaman YUKU...</span>
          </div>
        }
      >
        <div hidden={currentPath !== '/'} aria-hidden={currentPath !== '/'}>
          <HomePage onNavigate={handleNavigate} isActive={currentPath === '/'} />
        </div>
        {keepBrowseMounted && (
          <div hidden={currentPath !== '/talent'} aria-hidden={currentPath !== '/talent'}>
            <BrowseTalentPage
              initialActivity={initialActivityFilter}
              initialCity={initialCityFilter}
              initialMode={initialModeFilter}
              initialSearch={initialSearchFilter}
              isActive={currentPath === '/talent'}
              onNavigate={handleNavigate}
            />
          </div>
        )}
        {renderCurrentPage()}
      </Suspense>
    </MainLayout>
  );
}

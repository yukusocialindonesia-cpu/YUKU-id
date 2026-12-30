/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { MainLayout } from './layouts/MainLayout';
import { HomePage } from './pages/HomePage';

// Load secondary routes only when a visitor opens them. Keep the homepage eager
// so the first screen remains available without an additional route-chunk request.
const ProfessionalServicesPage = lazy(() => import('./pages/ProfessionalServicesPage').then((module) => ({ default: module.ProfessionalServicesPage })));
const ProfessionalProviderProfilePage = lazy(() => import('./pages/ProfessionalProviderProfilePage').then((module) => ({ default: module.ProfessionalProviderProfilePage })));
const ProfessionalServiceApplicationPage = lazy(() => import('./pages/ProfessionalServiceApplicationPage').then((module) => ({ default: module.ProfessionalServiceApplicationPage })));
const ProfessionalProviderDashboardPage = lazy(() => import('./pages/ProfessionalProviderDashboardPage').then((module) => ({ default: module.ProfessionalProviderDashboardPage })));
const MerchantPartnerPage = lazy(() => import('./pages/MerchantPartnerPage').then((module) => ({ default: module.MerchantPartnerPage })));
const AdminMerchantReviewPage = lazy(() => import('./pages/AdminMerchantReviewPage').then((module) => ({ default: module.AdminMerchantReviewPage })));
const MerchantCenterPage = lazy(() => import('./pages/MerchantCenterPage').then((module) => ({ default: module.MerchantCenterPage })));
const AdminProfessionalServicesPage = lazy(() => import('./pages/AdminProfessionalServicesPage').then((module) => ({ default: module.AdminProfessionalServicesPage })));
const AdminProfessionalDocumentInventoryPage = lazy(() => import('./pages/AdminProfessionalDocumentInventoryPage').then((module) => ({ default: module.AdminProfessionalDocumentInventoryPage })));
const CommunityPage = lazy(() => import('./pages/CommunityPage').then((module) => ({ default: module.CommunityPage })));
const BrowseTalentPage = lazy(() => import('./pages/BrowseTalentPage').then((module) => ({ default: module.BrowseTalentPage })));
const TalentDetailPage = lazy(() => import('./pages/TalentDetailPage').then((module) => ({ default: module.TalentDetailPage })));
const HowItWorksPage = lazy(() => import('./pages/HowItWorksPage').then((module) => ({ default: module.HowItWorksPage })));
const BecomeTalentPage = lazy(() => import('./pages/BecomeTalentPage').then((module) => ({ default: module.BecomeTalentPage })));
const DownloadPage = lazy(() => import('./pages/DownloadPage').then((module) => ({ default: module.DownloadPage })));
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
import { WelcomePopup } from './components/WelcomePopup';

const resolveAppRoute = (pathname: string, inviteType: string | null): AppRoute => {
  if (pathname === '/aktivasi-admin' || inviteType === 'invite') return '/aktivasi-admin';
  if (pathname === '/talent') return '/talent';
  if (pathname === '/jasa-profesional') return '/jasa-profesional';
  if (pathname === '/daftar-jasa-profesional') return '/daftar-jasa-profesional';
  if (pathname === '/dashboard-jasa-profesional') return '/dashboard-jasa-profesional';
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
  if (pathname === '/admin/inventaris-dokumen-profesional') return '/admin/inventaris-dokumen-profesional';
  if (pathname === '/admin/pesanan') return '/admin/pesanan';
  if (pathname === '/admin') return '/admin';
  if (pathname === '/download') return '/download';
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
};

export default function App() {
  const { user, role, isAuthLoading } = useAuth();
  const [currentPath, setCurrentPath] = useState<AppRoute>(() => {
    const inviteParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    return resolveAppRoute(window.location.pathname, inviteParams.get('type'));
  });
  const [activeTalentId, setActiveTalentId] = useState<string>(() =>
    window.location.pathname.startsWith('/talent/') ? window.location.pathname.replace('/talent/', '') : ''
  );
  const [keepBrowseMounted, setKeepBrowseMounted] = useState<boolean>(() => currentPath === '/talent');
  const talentScrollYRef = useRef(0);
  const talentMainScrollTopRef = useRef(0);
  const previousPathRef = useRef<AppRoute>(currentPath);
  const [activeProfessionalProviderId, setActiveProfessionalProviderId] = useState<string>(() =>
    window.location.pathname.startsWith('/jasa-profesional/') ? window.location.pathname.replace('/jasa-profesional/', '') : ''
  );
  const [activeMerchantBusinessId, setActiveMerchantBusinessId] = useState<string>(() => new URLSearchParams(window.location.search).get('businessId') || '');
  const [activeBookingId, setActiveBookingId] = useState<string>(() => new URLSearchParams(window.location.search).get('bookingId') || '');
  const [bookingNavigationVersion, setBookingNavigationVersion] = useState(0);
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
    setActiveMerchantBusinessId(searchParams.get('businessId') || '');
    setActiveBookingId(searchParams.get('bookingId') || '');
    setInitialActivityFilter(act);
    setInitialCityFilter(city);
    setInitialModeFilter(mode === 'online' || mode === 'offline' ? mode : 'all');

    const resolvedPath = resolveAppRoute(pathname, hashParams.get('type'));
    if (pathname.startsWith('/talent/')) {
      setActiveTalentId(pathname.replace('/talent/', '') || '');
    } else if (pathname.startsWith('/jasa-profesional/')) {
      setActiveProfessionalProviderId(pathname.replace('/jasa-profesional/', '') || '');
    }
    setCurrentPath(resolvedPath);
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

  // Lanjutkan onboarding setelah konfirmasi email membuat sesi aktif.
  // Metadata hanya menentukan tujuan navigasi; otorisasi Merchant tetap diperiksa server.
  useEffect(() => {
    const intent = user?.user_metadata?.onboarding_intent;
    if (isAuthLoading || !user || (intent !== 'professional_provider' && intent !== 'merchant_partner')) return;
    if (role === 'admin') return;
    const targetPath: AppRoute = intent === 'merchant_partner' ? '/merchant-center' : '/daftar-jasa-profesional';
    if (currentPath === targetPath) return;

    let cancelled = false;
    const continueOnboarding = async () => {
      if (cancelled) return;
      window.history.replaceState(null, '', targetPath);
      setCurrentPath(targetPath);
      try { localStorage.removeItem('yuku_onboarding_intent'); } catch {}
      try {
        const { error } = await supabase.auth.updateUser({ data: { onboarding_intent: null } });
        if (error) console.warn('YUKU: penanda onboarding belum dapat dibersihkan.', error);
      } catch (error) {
        console.warn('YUKU: penanda onboarding belum dapat dibersihkan.', error);
      }
    };
    void continueOnboarding();
    return () => { cancelled = true; };
  }, [currentPath, isAuthLoading, role, user]);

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
  useLayoutEffect(() => {
    const previousPath = previousPathRef.current;
    if (previousPath === '/talent/:id' && currentPath === '/talent') {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: talentScrollYRef.current, behavior: 'auto' });
          const mainScrollContainer = document.querySelector<HTMLElement>('.yuku-app-shell > main');
          if (mainScrollContainer) {
            mainScrollContainer.scrollTo({ top: talentMainScrollTopRef.current, behavior: 'auto' });
          }
        });
      });
    } else if (previousPath !== currentPath) {
      window.scrollTo({ top: 0, behavior: 'auto' });

      // Apply the route reset before the browser paints the new page. Native
      // Android scrolls inside the shared main element, not only window; doing
      // this in a passive effect can briefly paint the old offset under the
      // status bar after navigating back to another route.
      const mainScrollContainer = document.querySelector<HTMLElement>('.yuku-app-shell > main');
      if (mainScrollContainer) {
        mainScrollContainer.scrollTo({ top: 0, behavior: 'auto' });
      }

    }
    previousPathRef.current = currentPath;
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
      const mainScrollContainer = document.querySelector<HTMLElement>('.yuku-app-shell > main');
      talentMainScrollTopRef.current = mainScrollContainer?.scrollTop ?? 0;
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
    } else if (path === '/merchant-partner') {
      const businessId = params?.businessId || '';
      setActiveMerchantBusinessId(businessId);
      targetUrl = businessId ? `/merchant-partner?businessId=${encodeURIComponent(businessId)}` : '/merchant-partner';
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

    if (params?.bookingId && (path === '/riwayat-booking' || path === '/dashboard-talent')) {
      targetUrl = `${path}?bookingId=${encodeURIComponent(params.bookingId)}`;
      setActiveBookingId(params.bookingId);
      setBookingNavigationVersion((version) => version + 1);
    } else {
      setActiveBookingId('');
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
      case '/dashboard-jasa-profesional':
        return <ProfessionalProviderDashboardPage onNavigate={handleNavigate} />;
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
        return <MerchantPartnerPage onNavigate={handleNavigate} initialBusinessId={activeMerchantBusinessId} />;
      case '/admin/merchant-partners':
        return <AdminMerchantReviewPage onNavigate={handleNavigate} />;
      case '/dashboard-talent':
        return <TalentDashboardPage onNavigate={handleNavigate} />;
      case '/profil-talent':
        return <TalentDashboardPage initialTab="profile" onNavigate={handleNavigate} />;
      case '/status-pendaftaran-talent':
        return <TalentApplicationStatusPage onNavigate={handleNavigate} />;
      case '/riwayat-booking':
        return <BookingHistoryPage initialBookingId={activeBookingId || undefined} initialBookingRequestKey={bookingNavigationVersion} onNavigate={handleNavigate} />;
      case '/profil-saya':
        return <CustomerProfilePage onNavigate={handleNavigate} />;
      case '/admin/jasa-profesional':
        return <AdminProfessionalServicesPage onNavigate={handleNavigate} />;
      case '/admin/inventaris-dokumen-profesional':
        return <AdminProfessionalDocumentInventoryPage onNavigate={handleNavigate} />;
      case '/admin/pesanan':
        return <AdminPage initialTab="bookings" onNavigate={handleNavigate} />;
      case '/admin':
        return <AdminPage onNavigate={handleNavigate} />;
      case '/download':
        return <DownloadPage />;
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
      {currentPath === '/' && <WelcomePopup onClose={() => undefined} onContinue={() => undefined} />}
    </MainLayout>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, LogOut, ShieldCheck, ShoppingBag, Store, KeyRound, Sparkles, CircleHelp, FileText, Info, User, Download, BriefcaseBusiness } from 'lucide-react';
import { YukuUtilityIcon } from '../components/common/YukuUtilityIcon';
import { YukuIcon } from '../components/common/YukuIcon';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';
import { acquireBodyScrollLock } from '../utils/bodyScrollLock';

interface MobileBottomNavProps {
  currentPath: string;
  onNavigate: (path: AppRoute) => void;
  isNativeApp?: boolean;
}

type NavEntry = {
  label: string;
  route: AppRoute | null;
  icon: React.ReactNode;
  onPress: () => void;
};

/**
 * Navigasi bawah floating dengan jarak aman dari tepi layar HP.
 * Tujuan menu mengikuti capability snapshot, dengan fallback ke role lama.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ currentPath, onNavigate, isNativeApp = false }) => {
  const { user, role, adminAccess, accessSnapshot, isAuthLoading, signOut } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isHomeDockHidden, setIsHomeDockHidden] = useState(false);
  const lastHomeScrollTop = useRef(0);
  const menuDialogRef = useRef<HTMLDivElement>(null);

  // Hide the floating dock while deliberately scrolling down on long
  // discovery pages, then reveal it when the visitor scrolls up. Ignore
  // keyboard/focus viewport adjustments without a matching user gesture.
  useEffect(() => {
    const isPhoneWeb = !isNativeApp && window.matchMedia('(max-width: 767px)').matches;
    const autoHideRoute = currentPath === '/' || currentPath === '/jasa-profesional';
    if ((!isNativeApp && !isPhoneWeb) || !autoHideRoute) {
      setIsHomeDockHidden(false);
      return;
    }

    const nativeMain = document.querySelector<HTMLElement>('.yuku-app-shell > main');
    const documentScroller = document.scrollingElement as HTMLElement | null;
    const scrollElement = isNativeApp ? nativeMain : documentScroller;
    const scrollEventTarget: HTMLElement | Document = isNativeApp ? nativeMain! : document;
    if (!scrollElement) {
      setIsHomeDockHidden(false);
      return;
    }

    let lastScrollTop = scrollElement.scrollTop;
    let userScrollDirection: 'up' | 'down' | null = null;
    let lastTouchY: number | null = null;

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        lastTouchY = null;
        userScrollDirection = null;
        return;
      }
      lastTouchY = event.touches[0].clientY;
      // A tap (including focusing search and opening the keyboard) is not scroll intent.
      userScrollDirection = null;
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (lastTouchY === null || event.touches.length !== 1) return;
      const nextY = event.touches[0].clientY;
      const fingerDelta = lastTouchY - nextY;
      if (Math.abs(fingerDelta) > 4) {
        userScrollDirection = fingerDelta > 0 ? 'down' : 'up';
      }
      lastTouchY = nextY;
    };

    const handleWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || Math.abs(event.deltaY) < 1) return;
      userScrollDirection = event.deltaY > 0 ? 'down' : 'up';
    };

    const handleScroll = () => {
      if (isMenuOpen) return;
      const scrollTop = scrollElement.scrollTop;
      const delta = scrollTop - lastScrollTop;

      // Only apply direction changes when an actual vertical scroll follows
      // a vertical touch/trackpad gesture. Programmatic focus and keyboard
      // viewport adjustments have no matching gesture and are ignored.
      if (userScrollDirection === 'up' && delta < -1) {
        setIsHomeDockHidden(false);
      } else if (userScrollDirection === 'down' && delta > 1 && scrollTop > 72) {
        setIsHomeDockHidden(true);
      }

      if (delta !== 0) lastScrollTop = scrollTop;
    };

    scrollEventTarget.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: true, capture: true });
    window.addEventListener('wheel', handleWheel, { passive: true, capture: true });

    return () => {
      scrollEventTarget.removeEventListener('scroll', handleScroll);
      document.removeEventListener('touchstart', handleTouchStart, true);
      document.removeEventListener('touchmove', handleTouchMove, true);
      window.removeEventListener('wheel', handleWheel, true);
    };
  }, [isNativeApp, currentPath, isMenuOpen]);

  useEffect(() => {
    const openMobileMenu = () => setIsMenuOpen(true);
    window.addEventListener('yuku:open-mobile-menu', openMobileMenu);
    return () => window.removeEventListener('yuku:open-mobile-menu', openMobileMenu);
  }, []);
  
  useEffect(() => {
    if (!isMenuOpen) return;
    const previouslyFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseBodyScrollLock = acquireBodyScrollLock();
    const dialog = menuDialogRef.current;
    dialog?.focus();
    const getFocusableElements = () => dialog
      ? Array.from(dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      : [];
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsMenuOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = getFocusableElements();
      if (!focusable.length) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseBodyScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocusedElement?.isConnected) previouslyFocusedElement.focus();
    };
  }, [isMenuOpen]);

  const loggedIn = Boolean(user);
  const icon = 'block h-5 w-5 shrink-0';
  const customerAvailable = accessSnapshot?.capabilities.customer.available ?? (role === 'customer' || role === 'talent');
  const talentWorkspaceAvailable = accessSnapshot
    ? accessSnapshot.capabilities.talent?.status === 'approved'
    : role === 'talent';
  const talentApplicationPending = accessSnapshot?.capabilities.talent?.status === 'pending_review';
  const professionalProviderStatus = accessSnapshot?.capabilities.professionalProvider?.status ?? null;
  const professionalProviderApproved = professionalProviderStatus === 'approved';
  const adminWorkspaceAvailable = Boolean(adminAccess && (adminAccess.isSuperAdmin || adminAccess.permissions.length > 0));
  const merchantWorkspaceAvailable = accessSnapshot?.capabilities.merchantMemberships.some((membership) => (membership.status === 'active' || membership.status === 'invited')) ?? false;
  const profileRoute: AppRoute | null = !loggedIn
    ? '/login'
    : adminWorkspaceAvailable
      ? '/admin'
      : talentWorkspaceAvailable
        ? '/dashboard-talent'
        : professionalProviderApproved
          ? '/dashboard-jasa-profesional'
          : customerAvailable
            ? '/profil-saya'
            : professionalProviderStatus
              ? '/daftar-jasa-profesional'
              : merchantWorkspaceAvailable
                ? '/merchant-center'
                : null;

  const openProfile = () => {
    if (profileRoute) {
      onNavigate(profileRoute);
      return;
    }
    setIsMenuOpen(true);
  };

  const items: NavEntry[] = [
    { label: 'Beranda', route: '/', icon: <YukuIcon name="home" className={icon} variant="plain" />, onPress: () => onNavigate('/') },
    { label: 'Teman', route: '/talent', icon: <YukuIcon name="explore" className={icon} variant="plain" />, onPress: () => onNavigate('/talent') },
    { label: 'Komunitas', route: '/komunitas', icon: <YukuIcon name="friends" className={icon} variant="plain" />, onPress: () => onNavigate('/komunitas') },
    {
      label: 'Menu',
      route: null,
      icon: <YukuIcon name="menu" className={icon} variant="plain" />,
      onPress: () => setIsMenuOpen(true),
    },
    { label: loggedIn ? 'Profil' : 'Masuk', route: profileRoute, icon: <YukuIcon name="profile" className={icon} variant="plain" />, onPress: openProfile },
  ];

  const navShell = isNativeApp
    ? 'yuku-app-bottom-nav relative isolate fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+4px)] z-50 mx-auto w-auto max-w-xl rounded-[19px] border border-[#E7E7EB] bg-white shadow-[0_6px_18px_rgba(65,31,97,0.12),inset_0_1px_0_rgba(255,255,255,1)] px-1.5 py-0.5'
    : 'yuku-app-bottom-nav relative isolate lg:hidden fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+4px)] z-50 mx-auto w-auto max-w-xl rounded-[19px] border border-[#E7E7EB] bg-white shadow-[0_6px_18px_rgba(65,31,97,0.12),inset_0_1px_0_rgba(255,255,255,1)] px-1.5 py-0.5';

  if (isAuthLoading) {
    // Keep the loading placeholder in the same viewport-level portal as the
    // interactive dock. Otherwise the first auth frame can still be positioned
    // relative to a transformed app shell before the real dock mounts.
    return createPortal(
      <nav aria-hidden="true" className={navShell}>
        <div className="grid min-h-[48px] grid-cols-5" />
      </nav>,
      document.body,
    );
  }

  const go = (path: AppRoute) => {
    setIsMenuOpen(false);
    onNavigate(path);
  };

  const handleLogout = async () => {
    await signOut();
    setIsMenuOpen(false);
    onNavigate('/');
  };

  const menuLinks: { label: string; path: AppRoute; icon: React.ReactNode }[] = [
    ...(!isNativeApp ? [{ label: 'Download Aplikasi', path: '/download' as AppRoute, icon: <Download className="h-4 w-4" /> }] : []),
    ...(adminWorkspaceAvailable ? [{ label: 'Panel Admin', path: '/admin' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="shield" className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" /> }] : []),
    ...(adminAccess?.isSuperAdmin ? [{ label: 'Review Merchant', path: '/admin/merchant-partners' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="shield" className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" /> }] : []),
    ...(accessSnapshot?.capabilities.talent?.status === 'approved' || (!accessSnapshot && role === 'talent')
      ? [{ label: 'Dashboard Talent', path: '/dashboard-talent' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="sparkle" className="h-4 w-4" /> : <Sparkles className="h-4 w-4" /> }] : []),
    ...(talentApplicationPending
      ? [{ label: 'Status Pendaftaran Talent', path: '/status-pendaftaran-talent' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="sparkle" className="h-4 w-4" /> : <Sparkles className="h-4 w-4" /> }] : []),
    ...(customerAvailable
      ? [{ label: talentWorkspaceAvailable ? 'Profil Customer' : 'Profil Saya', path: '/profil-saya' as AppRoute, icon: <User className="h-4 w-4" /> }]
      : []),
    ...(customerAvailable ? [
      { label: 'Riwayat Booking', path: '/riwayat-booking' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="shopping" className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" /> },
      { label: 'Verifikasi e-KTP', path: '/verifikasi-ktp' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="shield" className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" /> },
    ] : []),
    ...(merchantWorkspaceAvailable
      ? [{ label: 'Merchant Center', path: '/merchant-center' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="store" className="h-4 w-4" /> : <Store className="h-4 w-4" /> }]
      : []),
    ...(professionalProviderApproved
      ? [
          { label: 'Dashboard Jasa Profesional', path: '/dashboard-jasa-profesional' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="shopping" className="h-4 w-4" /> : <BriefcaseBusiness className="h-4 w-4" /> },
        ]
      : professionalProviderStatus
        ? [
            { label: 'Pengajuan Jasa Profesional', path: '/daftar-jasa-profesional' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="shopping" className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" /> },
          ]
        : []),
    ...(loggedIn
      ? [{ label: 'Ganti Kata Sandi', path: '/ganti-sandi' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="key" className="h-4 w-4" /> : <KeyRound className="h-4 w-4" /> }]
      : []),
    ...(!loggedIn ? [
          { label: 'Teman Aktivitas', path: '/talent' as AppRoute, icon: <YukuIcon name="explore" className="h-4 w-4" variant="plain" /> },
          { label: 'Jasa Profesional', path: '/jasa-profesional' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="shopping" className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" /> },
          { label: 'Merchant Partner', path: '/merchant-partner' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="store" className="h-4 w-4" /> : <Store className="h-4 w-4" /> },
          { label: 'Cara Kerja', path: '/cara-kerja' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="help" className="h-4 w-4" /> : <CircleHelp className="h-4 w-4" /> },
          { label: 'Tentang YUKU', path: '/tentang' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="info" className="h-4 w-4" /> : <Info className="h-4 w-4" /> },
          { label: 'Pusat Bantuan', path: '/bantuan' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="help" className="h-4 w-4" /> : <CircleHelp className="h-4 w-4" /> },
          { label: 'Syarat & Ketentuan', path: '/syarat-ketentuan' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="document" className="h-4 w-4" /> : <FileText className="h-4 w-4" /> },
          { label: 'Kebijakan Privasi', path: '/kebijakan-privasi' as AppRoute, icon: isNativeApp ? <YukuUtilityIcon name="document" className="h-4 w-4" /> : <FileText className="h-4 w-4" /> },
    ] : []),
  ];

  // Render fixed overlays at document.body level. A transformed/contained app shell
  // can otherwise become the containing block for position:fixed and shift/crop the dock.
  return createPortal((
    <>
    {isMenuOpen && (
      <div ref={menuDialogRef} tabIndex={-1} className={`fixed inset-0 z-[60] ${isNativeApp ? '' : 'lg:hidden'}`} role="dialog" aria-modal="true" aria-label="Menu YUKU">
        <button type="button" aria-label="Tutup menu" onClick={() => setIsMenuOpen(false)} className="absolute inset-0 h-full w-full bg-[#1B1028]/40" />
        <section className="absolute inset-x-0 bottom-[calc(66px+env(safe-area-inset-bottom))] mx-auto flex max-h-[min(76dvh,640px)] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-[#E7E7EB] bg-white shadow-[0_-12px_40px_rgba(35,15,60,0.18)]">
          <div className="flex items-center justify-between border-b border-[#E7E7EB] px-4 py-3">
            <div>
              <p className="text-base font-extrabold text-[#391071]">Menu YUKU</p>
              <p className="text-xs text-[#77747F]">{user?.user_metadata?.full_name || user?.email || 'Jelajahi layanan YUKU'}</p>
            </div>
            <button type="button" onClick={() => setIsMenuOpen(false)} aria-label="Tutup menu" className="flex h-10 w-10 items-center justify-center rounded-full text-[#6819C8] hover:bg-[#F7F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0]">{isNativeApp ? <YukuUtilityIcon name="close" className="h-5 w-5" /> : <X className="h-5 w-5" />}</button>
          </div>
          <div className="overflow-y-auto overscroll-contain p-3">
            {menuLinks.length > 0 && <p className="mb-2 px-1 text-xs font-extrabold uppercase tracking-wide text-[#77747F]">Jelajahi YUKU</p>}
            <div className="grid grid-cols-2 gap-2">
              {menuLinks.map((link) => (
                <button key={link.path} type="button" onClick={() => go(link.path)} className="group flex min-h-12 items-center gap-2 rounded-xl border border-[#E7E7EB] bg-white px-3 py-2 text-left text-xs font-semibold text-[#4F129B] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E7E7EB] hover:bg-[#F7F7F8] hover:shadow-[0_4px_12px_rgba(79,22,157,0.08)] active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F7F7F8] text-[#6819C8] ring-1 ring-[#E7E7EB] transition-transform duration-200 group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">{link.icon}</span><span>{link.label}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 border-t border-[#E7E7EB] pt-3">
              {loggedIn ? (
                <div className="space-y-2">
                  <p className="px-1 text-xs font-extrabold uppercase tracking-wide text-[#77747F]">Lanjutkan dengan akun YUKU</p>
                  <button type="button" onClick={() => go('/profil-saya')} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#E5D8F5] bg-white px-3 text-left text-sm font-semibold text-[#4F129B] transition-colors hover:bg-[#F8F4FC] active:scale-[0.99] motion-reduce:transition-none">
                    <span>Gunakan sebagai Member</span><span aria-hidden="true" className="text-base">›</span>
                  </button>
                  <button type="button" onClick={() => go('/daftar-talent')} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#E5D8F5] bg-white px-3 text-left text-sm font-semibold text-[#4F129B] transition-colors hover:bg-[#F8F4FC] active:scale-[0.99] motion-reduce:transition-none">
                    <span>Daftar sebagai Teman Aktivitas</span><span aria-hidden="true" className="text-base">›</span>
                  </button>
                  {professionalProviderApproved ? (
                    <button type="button" onClick={() => go('/dashboard-jasa-profesional')} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#E5D8F5] bg-white px-3 text-left text-sm font-semibold text-[#4F129B] transition-colors hover:bg-[#F8F4FC] active:scale-[0.99] motion-reduce:transition-none">
                      <span>Dashboard Jasa Profesional</span><span aria-hidden="true" className="text-base">›</span>
                    </button>
                  ) : (
                    <button type="button" onClick={() => go('/daftar-jasa-profesional')} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#E5D8F5] bg-white px-3 text-left text-sm font-semibold text-[#4F129B] transition-colors hover:bg-[#F8F4FC] active:scale-[0.99] motion-reduce:transition-none">
                      <span>Daftar sebagai Penyedia Jasa Profesional</span><span aria-hidden="true" className="text-base">›</span>
                    </button>
                  )}
                  <button type="button" onClick={handleLogout} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#FDECEF] px-4 text-sm font-bold text-[#B4233D] transition-colors hover:bg-[#FCE1E7] active:scale-[0.99] motion-reduce:transition-none">{isNativeApp ? <YukuUtilityIcon name="logout" className="h-4 w-4" /> : <LogOut className="h-4 w-4" />}Keluar dari Akun</button>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="px-1 text-xs font-extrabold uppercase tracking-wide text-[#77747F]">Bergabung dengan YUKU</p>
                  <button type="button" onClick={() => { try { localStorage.removeItem('yuku_onboarding_intent'); sessionStorage.removeItem('yuku_onboarding_intent'); } catch {} go('/register'); }} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#E5D8F5] bg-white px-3 text-left text-sm font-semibold text-[#4F129B] transition-colors hover:bg-[#F8F4FC] active:scale-[0.99] motion-reduce:transition-none">
                    <span>Daftar sebagai Member</span><span aria-hidden="true" className="text-base">›</span>
                  </button>
                  <button type="button" onClick={() => go('/daftar-talent')} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#E5D8F5] bg-white px-3 text-left text-sm font-semibold text-[#4F129B] transition-colors hover:bg-[#F8F4FC] active:scale-[0.99] motion-reduce:transition-none">
                    <span>Daftar sebagai Teman Aktivitas</span><span aria-hidden="true" className="text-base">›</span>
                  </button>
                  <button type="button" onClick={() => go('/daftar-jasa-profesional')} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#E5D8F5] bg-white px-3 text-left text-sm font-semibold text-[#4F129B] transition-colors hover:bg-[#F8F4FC] active:scale-[0.99] motion-reduce:transition-none">
                    <span>Daftar sebagai Penyedia Jasa Profesional</span><span aria-hidden="true" className="text-base">›</span>
                  </button>
                  <button type="button" onClick={() => go('/login')} className="min-h-11 w-full rounded-xl bg-[#6819C8] text-sm font-bold text-white transition-colors hover:bg-[#5714A8] active:scale-[0.99] motion-reduce:transition-none">Masuk ke Akun</button>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    )}
    <nav
      aria-label="Navigasi utama YUKU"
      className={`${navShell}${(currentPath === '/' || currentPath === '/jasa-profesional') && isHomeDockHidden ? ' yuku-home-dock-hidden' : ''}`}
      aria-hidden={(currentPath === '/' || currentPath === '/jasa-profesional') && isHomeDockHidden}
      inert={(currentPath === '/' || currentPath === '/jasa-profesional') && isHomeDockHidden}
    >
      <ul className="mx-auto grid w-full max-w-xl grid-cols-5 gap-1">
        {items.map((item) => {
          const active =
            !isMenuOpen &&
            item.route !== null &&
            item.route !== '/admin' &&
            (currentPath === item.route ||
              (item.route !== '/' && currentPath.startsWith(item.route)));
          const selected = active || (item.label === 'Menu' && isMenuOpen);
          const iconTone = selected ? 'text-[#6819C8]' : 'text-[#77747F]';

          return (
            <li key={item.label} className="min-w-0">
              <button
                type="button"
                aria-label={item.label === 'Menu' ? 'Buka menu lainnya' : item.label}
                onClick={item.onPress}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex min-h-[42px] w-full flex-col items-center justify-center gap-0.5 rounded-[15px] px-0.5 py-1 text-[10px] sm:text-[11px] font-semibold transition-colors duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0] focus-visible:ring-offset-1 ${
                  selected
                    ? 'bg-[#F2EEF7] text-[#4F129B]'
                    : 'text-[#77747F] hover:bg-[#F7F7F8] hover:text-[#4F129B]'
                }`}
              >
                <span className={`flex h-6 w-6 items-center justify-center transition-colors duration-200 motion-reduce:transition-none ${iconTone}`}>
                  {item.icon}
                </span>
                <span className={`max-w-full truncate leading-none transition-all duration-200 motion-reduce:transition-none ${selected ? "font-extrabold tracking-[0.01em] text-[#4F129B]" : ""}`}>{item.label}</span>
                <span aria-hidden="true" className={`h-[3px] rounded-full transition-all duration-200 motion-reduce:transition-none ${
                  selected ? 'mt-0.5 w-3 bg-[#6819C8]' : 'mt-0.5 w-0 bg-transparent'
                }`} />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
    </>
  ), document.body);
};

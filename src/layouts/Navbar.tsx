import React, { useState, useEffect, useRef } from 'react';
import { Menu, X, User, Sparkles, LogOut, ShoppingBag, ShieldCheck, KeyRound, ChevronDown, Store } from 'lucide-react';
import { BrandLogo } from '../components/common/BrandLogo';
import { NotificationBell } from '../components/common/NotificationBell';
import { AppRoute } from '../types/navigation';
import { useAuth } from '../contexts/AuthContext';

interface NavbarProps {
  currentPath: string;
  onNavigate: (path: AppRoute) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentPath, onNavigate }) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const { user: currentUser, role: userRole, adminAccess, accessSnapshot, isAuthLoading, signOut } = useAuth();
  const customerAvailable = accessSnapshot?.capabilities.customer.available ?? (userRole === 'customer' || userRole === 'talent');
  const talentWorkspaceAvailable = accessSnapshot
    ? accessSnapshot.capabilities.talent?.status === 'approved'
    : userRole === 'talent';
  const professionalWorkspaceAvailable = Boolean(accessSnapshot?.capabilities.professionalProvider);

  useEffect(() => {
    const openMenu = () => setIsMobileMenuOpen(true);
    window.addEventListener('yuku:open-menu', openMenu);
    return () => window.removeEventListener('yuku:open-menu', openMenu);
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMobileMenuOpen(false);
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isMobileMenuOpen]);

  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navLinks: { label: string; href: AppRoute }[] = [
    { label: 'Beranda', href: '/' },
    { label: 'Jelajah', href: '/talent' },
    { label: 'Merchant', href: '/merchant-partner' },
    { label: 'Komunitas', href: '/komunitas' },
    { label: 'Cara Kerja', href: '/cara-kerja' },
    { label: 'Tentang Kami', href: '/tentang' },
    { label: 'FAQ', href: '/faq' },
  ];

  // Public visitor menu leads with YUKU's core products, then supporting information.
  const visitorNavLinks: { label: string; href: AppRoute }[] = [
    { label: 'Teman Aktivitas', href: '/talent' },
    { label: 'Jasa Profesional', href: '/jasa-profesional' },
    { label: 'Komunitas', href: '/komunitas' },
    { label: 'Merchant Partner', href: '/merchant-partner' },
    { label: 'Cara Kerja', href: '/cara-kerja' },
    { label: 'Tentang YUKU', href: '/tentang' },
    { label: 'Pusat Bantuan', href: '/bantuan' },
    { label: 'FAQ', href: '/faq' },
  ];

  const handleLinkClick = (href: AppRoute) => {
    setIsMobileMenuOpen(false);
    setIsAccountMenuOpen(false);
    onNavigate(href);
  };

  const handleLogout = async () => {
    await signOut();
    setIsAccountMenuOpen(false);
    setIsMobileMenuOpen(false);
    onNavigate('/');
  };

  const displayName =
    currentUser?.user_metadata?.full_name ||
    currentUser?.email?.split('@')[0] ||
    'Pengguna';

  // Selama sesi + role belum pulih: hanya logo, tanpa menu / tombol Masuk / Daftar.
  // Tetap SATU <header> dengan tinggi yang sama agar layout tidak bergeser.
  if (isAuthLoading) {
    return (
      <header
        className="sticky inset-x-0 top-0 pt-[env(safe-area-inset-top)] xl:pt-0 xl:sticky xl:inset-x-auto xl:top-3 z-40 w-full xl:w-[calc(100%-2rem)] bg-white xl:bg-white/75 backdrop-blur-none xl:backdrop-blur-2xl border-b xl:border border-white/80 xl:border-[#EEE5FF] shadow-[0_8px_28px_-18px_rgba(108,29,201,0.10)] xl:shadow-[0_16px_42px_-20px_rgba(108,29,201,0.10)] xl:rounded-2xl xl:w-[calc(100%-2rem)] xl:max-w-7xl xl:mx-auto"
        aria-busy="true"
      >
        <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-8 h-14 min-[376px]:h-14 min-[431px]:h-[60px] lg:h-16 min-[1440px]:h-[76px]">
            <div className="shrink-0 flex items-center">
              <BrandLogo size="md" showTagline={false} className="[&>img]:h-9 min-[431px]:[&>img]:h-10 lg:[&>img]:h-11 xl:[&>img]:h-12" onClick={() => onNavigate('/')} />
            </div>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky inset-x-0 top-0 pt-[env(safe-area-inset-top)] xl:pt-0 z-40 w-full border-b border-[#EEE5FF] bg-white/95 shadow-[0_8px_28px_-18px_rgba(108,29,201,0.16)] backdrop-blur-xl xl:sticky xl:inset-x-auto xl:top-3 xl:w-[calc(100%-2rem)] xl:max-w-7xl xl:rounded-2xl xl:border xl:shadow-[0_12px_36px_rgba(108,29,201,0.10)] xl:mx-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Bar 3-Zone Contract: Brand — Links — 1 Primary Action */}
        <div className="flex items-center justify-between gap-8 h-14 min-[376px]:h-14 min-[431px]:h-[60px] lg:h-16 min-[1440px]:h-[76px]">
          {/* Zone 1: Single Brand Element */}
          <div className="shrink-0 flex items-center">
            <BrandLogo
              size="md"
              showTagline={false}
              className="[&>img]:h-9 min-[431px]:[&>img]:h-10 lg:[&>img]:h-11 xl:[&>img]:h-12"
              onClick={() => handleLinkClick('/')}
            />
          </div>

          {/* Zone 2: 4-5 Concise Single-line Nav Links (Desktop) */}
          <nav className="hidden xl:flex items-center gap-7 text-sm font-semibold text-slate-600">
            {navLinks.map((link) => {
              const isActive =
                currentPath === link.href ||
                (link.href !== '/' && currentPath.startsWith(link.href));
              return (
                <button
                  key={link.href}
                  onClick={() => handleLinkClick(link.href)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`whitespace-nowrap transition-colors relative py-1 cursor-pointer ${
                    isActive
                      ? 'text-[#53169D] font-bold'
                      : 'hover:text-[#6C1DC9] text-slate-600'
                  }`}
                >
                  {link.label}
                  {isActive && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#6C1DC9] to-[#8B5CF6] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Shared notification + responsive account actions */}
          <div className="flex items-center gap-2 xl:gap-3 shrink-0">
            {currentUser && (
              <NotificationBell
                userId={currentUser.id}
                userRole={userRole}
                onNavigate={handleLinkClick}
              />
            )}
            <div className="hidden xl:flex items-center gap-3">
            {currentUser ? (
              <div className="flex items-center gap-2.5">
                {userRole === 'admin' && (
                  <button
                    onClick={() => handleLinkClick('/admin')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer ${
                      currentPath === '/admin'
                        ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                        : 'bg-amber-50 text-amber-950 border-amber-200 hover:bg-amber-100'
                    }`}
                    title="Buka Panel Admin & Kurasi YUKU"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                    <span>Admin Panel</span>
                  </button>
                )}

                {adminAccess?.isSuperAdmin && (
                  <button
                    onClick={() => handleLinkClick('/admin/merchant-partners')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer ${
                      currentPath === '/admin/merchant-partners'
                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                        : 'bg-amber-50 text-amber-950 border-amber-200 hover:bg-amber-100'
                    }`}
                    title="Review pengajuan Merchant Partner"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Review Merchant</span>
                  </button>
                )}

                {talentWorkspaceAvailable && (
                  <button
                    onClick={() => handleLinkClick('/dashboard-talent')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer ${
                      currentPath === '/dashboard-talent'
                        ? 'bg-[#6C1DC9] text-white border-[#6C1DC9] shadow-xs'
                        : 'bg-[#F6F1FF] text-[#53169D] border-[#DDCCFF] hover:bg-[#EEE5FF]'
                    }`}
                    title="Buka Dashboard Talent"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Dashboard Talent</span>
                  </button>
                )}

                <button
                  onClick={() => handleLinkClick('/merchant-center')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer ${
                    currentPath === '/merchant-center'
                      ? 'bg-[#6C1DC9] text-white border-[#6C1DC9] shadow-xs'
                      : 'bg-[#F6F1FF] text-[#53169D] border-[#DDCCFF] hover:bg-[#EEE5FF]'
                  }`}
                  title="Kelola atau daftarkan bisnis Merchant Partner"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{accessSnapshot?.capabilities.merchantMemberships.length ? 'Merchant Center' : 'Daftarkan Bisnis'}</span>
                </button>

                {professionalWorkspaceAvailable && (
                  <button
                    onClick={() => handleLinkClick('/daftar-jasa-profesional')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors flex items-center gap-1.5 cursor-pointer ${
                      currentPath === '/daftar-jasa-profesional'
                        ? 'bg-[#6C1DC9] text-white border-[#6C1DC9] shadow-xs'
                        : 'bg-[#F6F1FF] text-[#53169D] border-[#DDCCFF] hover:bg-[#EEE5FF]'
                    }`}
                    title="Lihat status dan riwayat pengajuan jasa profesional"
                  >
                    <ShoppingBag className="w-3.5 h-3.5 text-[#6C1DC9]" />
                    <span>Pengajuan Profesional</span>
                  </button>
                )}

                {customerAvailable && (
                  <>
                    <button
                      onClick={() => handleLinkClick('/riwayat-booking')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        currentPath === '/riwayat-booking'
                          ? 'bg-[#6C1DC9] text-white border-[#6C1DC9] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                      title="Lihat riwayat booking dan status pesanan customer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 text-slate-500" />
                      <span>Pesanan Saya</span>
                    </button>

                    <button
                      onClick={() => handleLinkClick('/verifikasi-ktp')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        currentPath === '/verifikasi-ktp'
                          ? 'bg-[#6C1DC9] text-white border-[#6C1DC9] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                      title="Ajukan atau periksa status verifikasi e-KTP customer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Verifikasi KTP</span>
                    </button>
                  </>
                )}

                <div className="relative" ref={accountMenuRef}>
                  <button
                    type="button"
                    onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                    className="flex items-center gap-2 px-3 py-1.5 bg-purple-50 hover:bg-purple-100/80 border border-purple-200 rounded-xl transition-colors cursor-pointer"
                    aria-expanded={isAccountMenuOpen}
                    aria-haspopup="menu"
                  >
                    <div className="w-6 h-6 rounded-full bg-[#6C1DC9] text-white flex items-center justify-center text-xs font-bold">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-xs font-bold text-[#53169D] max-w-[120px] truncate">
                      {displayName}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[#6C1DC9] transition-transform ${
                        isAccountMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isAccountMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-3 w-56 bg-white/90 backdrop-blur-2xl rounded-2xl border border-white shadow-[0_22px_55px_-22px_rgba(108,29,201,0.18)] ring-1 ring-purple-100/70 py-2 z-50"
                    >
                      <div className="px-3.5 py-2 border-b border-slate-100">
                        <div className="text-xs font-bold text-slate-900 truncate">{displayName}</div>
                        <div className="text-[11px] text-slate-500 truncate">{currentUser.email}</div>
                      </div>

                      <div className="py-1">
                        {customerAvailable && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleLinkClick('/profil-saya')}
                            className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                              currentPath === '/profil-saya' ? 'bg-purple-50 text-[#53169D] font-bold' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <User className="w-3.5 h-3.5 text-[#6C1DC9]" />
                            <span>Profil Saya</span>
                          </button>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/ganti-sandi')}
                          className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                            currentPath === '/ganti-sandi'
                              ? 'bg-purple-50 text-[#53169D] font-bold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#6C1DC9]" />
                          <span>Ganti Kata Sandi</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleLogout}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Keluar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <button
                  onClick={() => handleLinkClick('/login')}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-[#53169D] transition-colors cursor-pointer"
                >
                  Masuk
                </button>

                <button
                  onClick={() => handleLinkClick('/register')}
                  className="min-h-11 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#53169D] via-[#6C1DC9] to-[#8B5CF6] hover:from-[#3D1174] hover:to-[#6C1DC9] rounded-lg shadow-xs hover:shadow transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Daftar Sekarang</span>
                </button>
              </>
            )}
            </div>

            {/* Mobile Menu Button */}
            <div className="xl:hidden flex items-center gap-1.5">
            {!currentUser && (
              <>
                <button
                  type="button"
                  onClick={() => handleLinkClick('/login')}
                  className="min-h-10 rounded-xl px-2.5 text-xs font-bold text-[#53169D] transition-colors hover:bg-[#F6F1FF]"
                >
                  Masuk
                </button>
                <button
                  type="button"
                  onClick={() => handleLinkClick('/register')}
                  className="min-h-10 rounded-xl bg-gradient-to-r from-[#53169D] to-[#6C1DC9] px-3 text-xs font-bold text-white shadow-sm transition hover:shadow-md"
                >
                  Daftar
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((open) => !open)}
              className="min-h-11 min-w-11 p-1.5 sm:p-2.5 inline-flex items-center justify-center rounded-xl border border-[#EEE5FF] bg-white/75 text-slate-600 shadow-sm hover:bg-purple-50 hover:text-[#6C1DC9] transition-all"
              aria-label={isMobileMenuOpen ? 'Tutup navigasi' : 'Buka navigasi'}
              aria-expanded={isMobileMenuOpen}
              aria-controls="yuku-mobile-navigation"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5 sm:w-6 sm:h-6" /> : <Menu className="w-5 h-5 sm:w-6 sm:h-6" />}
            </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div
          id="yuku-mobile-navigation"
          className="xl:hidden border-t border-[#EEE5FF] bg-white/95 px-3 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_24px_50px_-28px_rgba(108,29,201,0.18)] backdrop-blur-2xl max-h-[calc(100dvh-3.5rem-4rem-env(safe-area-inset-bottom))] min-[376px]:max-h-[calc(100dvh-3.75rem-4rem-env(safe-area-inset-bottom))] min-[431px]:max-h-[calc(100dvh-4rem-4rem-env(safe-area-inset-bottom))] md:max-h-[calc(100dvh-4rem)] lg:max-h-[calc(100dvh-4.5rem)] overflow-y-auto animate-in fade-in slide-in-from-top-2 duration-150"
        >
          {currentUser && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-[#E5D9F5] bg-gradient-to-br from-[#F6F1FF] to-white p-3 shadow-[0_10px_25px_-18px_rgba(108,29,201,0.14)]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#6C1DC9] text-white flex items-center justify-center text-xs font-bold">
                  {displayName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-bold text-purple-950">{displayName}</div>
                  <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                    {currentUser.email}
                  </div>
                </div>
              </div>
            </div>
          )}

          <nav aria-label="Navigasi utama YUKU" className="flex flex-col gap-1 mb-3">
            {currentUser && (
              <>
                {userRole === 'admin' && (
                  <button
                    onClick={() => handleLinkClick('/admin')}
                    className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                      currentPath === '/admin'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-amber-50 text-amber-950 hover:bg-amber-100'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-700" />
                    <span>Admin Panel</span>
                  </button>
                )}

                {adminAccess?.isSuperAdmin && (
                  <button
                    onClick={() => handleLinkClick('/admin/merchant-partners')}
                    className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                      currentPath === '/admin/merchant-partners' ? 'bg-amber-100 text-amber-950' : 'bg-amber-50 text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-700" />
                    <span>Review Merchant</span>
                  </button>
                )}

                {talentWorkspaceAvailable && (
                  <button
                    onClick={() => handleLinkClick('/dashboard-talent')}
                    className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                      currentPath === '/dashboard-talent'
                        ? 'bg-gradient-to-r from-[#53169D] to-[#6C1DC9] text-white shadow-sm'
                        : 'bg-purple-50 text-[#53169D] hover:bg-purple-100'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <span>Dashboard Talent</span>
                  </button>
                )}

                {customerAvailable && (
                  <>
                    <button
                      onClick={() => handleLinkClick('/profil-saya')}
                      className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                        currentPath === '/profil-saya' ? 'bg-purple-100 text-[#53169D]' : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <User className="w-4 h-4 text-[#6C1DC9]" />
                      <span>Profil Saya</span>
                    </button>
                    <button
                      onClick={() => handleLinkClick('/riwayat-booking')}
                      className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                        currentPath === '/riwayat-booking'
                          ? 'bg-purple-100 text-[#53169D]'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <ShoppingBag className="w-4 h-4 text-[#6C1DC9]" />
                      <span>Riwayat Booking (Customer)</span>
                    </button>

                    <button
                      onClick={() => handleLinkClick('/verifikasi-ktp')}
                      className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                        currentPath === '/verifikasi-ktp'
                          ? 'bg-purple-100 text-[#53169D]'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Verifikasi e-KTP Customer</span>
                    </button>
                  </>
                )}

                <button
                  onClick={() => handleLinkClick('/merchant-center')}
                  className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                    currentPath === '/merchant-center' ? 'bg-[#EEE5FF] text-[#53169D]' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <Store className="w-4 h-4 text-[#6C1DC9]" />
                  <span>{accessSnapshot?.capabilities.merchantMemberships.length ? 'Merchant Center' : 'Daftarkan Bisnis'}</span>
                </button>

                {professionalWorkspaceAvailable && (
                  <button
                    onClick={() => handleLinkClick('/daftar-jasa-profesional')}
                    className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                      currentPath === '/daftar-jasa-profesional' ? 'bg-[#EEE5FF] text-[#53169D]' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4 text-[#6C1DC9]" />
                    <span>Pengajuan Profesional</span>
                  </button>
                )}

                <button
                  onClick={() => handleLinkClick('/ganti-sandi')}
                  className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors flex items-center gap-2 ${
                    currentPath === '/ganti-sandi'
                      ? 'bg-purple-100 text-[#53169D]'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <KeyRound className="w-4 h-4 text-[#6C1DC9]" />
                  <span>Ganti Kata Sandi</span>
                </button>
              </>
            )}

            {(currentUser
              ? navLinks.filter((link) => !['/', '/talent', '/komunitas'].includes(link.href))
              : visitorNavLinks
            ).map((link) => (
              <button
                key={link.href}
                onClick={() => handleLinkClick(link.href)}
                aria-current={currentPath === link.href || (link.href !== '/' && currentPath.startsWith(link.href)) ? 'page' : undefined}
                className={`text-left min-h-11 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  currentPath === link.href || (link.href !== '/' && currentPath.startsWith(link.href))
                    ? 'bg-purple-50 text-[#53169D] font-bold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {link.label}
              </button>
            ))}
          </nav>

          <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
            {currentUser ? (
              <button
                onClick={handleLogout}
                className="w-full min-h-12 py-3 text-center text-sm font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar dari Akun</span>
              </button>
            ) : (
              <>
                <button
                  onClick={() => handleLinkClick('/login')}
                  className="w-full min-h-12 py-3 text-center text-sm font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  Masuk ke Akun
                </button>
                <button
                  onClick={() => handleLinkClick('/register')}
                  className="w-full min-h-12 py-3 text-center text-sm font-bold text-white bg-gradient-to-r from-[#53169D] to-[#6C1DC9] rounded-xl shadow-xs"
                >
                  Daftar Akun Customer
                </button>
                <button
                  onClick={() => handleLinkClick('/daftar-talent')}
                  className="w-full py-2 text-center text-xs font-semibold text-[#6C1DC9] hover:text-[#53169D] transition-colors"
                >
                  Ingin bergabung jadi Talent?
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

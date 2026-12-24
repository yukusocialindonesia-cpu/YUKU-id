import React, { useState, useEffect, useRef } from 'react';
import { User, Sparkles, LogOut, ShoppingBag, ShieldCheck, KeyRound, ChevronDown, Store } from 'lucide-react';
import { BrandLogo } from '../components/common/BrandLogo';
import { NotificationBell } from '../components/common/NotificationBell';
import { AppRoute } from '../types/navigation';
import { useAuth } from '../contexts/AuthContext';

interface NavbarProps {
  currentPath: string;
  onNavigate: (path: AppRoute) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentPath, onNavigate }) => {
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const { user: currentUser, role: userRole, adminAccess, accessSnapshot, isAuthLoading, signOut } = useAuth();
  const customerAvailable = accessSnapshot?.capabilities.customer.available ?? (userRole === 'customer' || userRole === 'talent');
  const talentWorkspaceAvailable = accessSnapshot
    ? accessSnapshot.capabilities.talent?.status === 'approved'
    : userRole === 'talent';
  const professionalProviderStatus = accessSnapshot?.capabilities.professionalProvider?.status ?? null;
  const professionalWorkspaceRoute: AppRoute = professionalProviderStatus === 'approved' ? '/dashboard-jasa-profesional' : '/daftar-jasa-profesional';
  const professionalWorkspaceLabel = professionalProviderStatus === 'approved' ? 'Dashboard Jasa Profesional' : professionalProviderStatus ? 'Status Pengajuan Profesional' : 'Daftar Jasa Profesional';
  const adminWorkspaceAvailable = Boolean(adminAccess && (adminAccess.isSuperAdmin || adminAccess.permissions.length > 0));
  const merchantWorkspaceAvailable = accessSnapshot?.capabilities.merchantMemberships.some((membership) => (membership.status === 'active' || membership.status === 'invited')) ?? false;



  // Tutup dropdown akun ketika sesi dipulihkan atau identitas akun berubah.
  useEffect(() => {
    setIsAccountMenuOpen(false);
  }, [currentUser?.id, isAuthLoading]);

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
    { label: 'Teman Aktivitas', href: '/talent' },
    { label: 'Jasa Profesional', href: '/jasa-profesional' },
    { label: 'Komunitas', href: '/komunitas' },
    { label: 'Merchant Partner', href: '/merchant-partner' },
    { label: 'Cara Kerja', href: '/cara-kerja' },
  ];

  const handleLinkClick = (href: AppRoute) => {
    setIsAccountMenuOpen(false);
    onNavigate(href);
  };

  const handleLogout = async () => {
    await signOut();
    setIsAccountMenuOpen(false);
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
        className={`sticky inset-x-0 top-0 pt-[env(safe-area-inset-top)] lg:pt-0 lg:sticky lg:inset-x-auto lg:top-3 z-40 w-full lg:w-[calc(100%-2rem)] bg-white lg:bg-white backdrop-blur-md lg:backdrop-blur-lg border-b lg:border border-[#E7E7EB] shadow-[0_4px_16px_-12px_rgba(36,33,42,0.12)] lg:shadow-[0_8px_24px_-16px_rgba(36,33,42,0.10)] lg:rounded-2xl lg:w-[calc(100%-2rem)] lg:max-w-7xl lg:mx-auto ${currentPath === '/' ? 'yuku-home-desktop-navbar' : ''}`}
        aria-busy="true"
      >
        <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3 xl:gap-5 h-14 min-[376px]:h-14 min-[431px]:h-[60px] lg:h-16 min-[1440px]:h-[76px]">
            <div className="shrink-0 flex items-center">
              <BrandLogo size="md" showTagline={false} className="[&>img]:h-[46px]" onClick={() => onNavigate('/')} />
            </div>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className={`sticky inset-x-0 top-0 pt-[env(safe-area-inset-top)] lg:pt-0 z-40 w-full border-b border-[#E7E7EB] bg-white/95 shadow-[0_4px_16px_-12px_rgba(36,33,42,0.12)] backdrop-blur-md lg:sticky lg:inset-x-auto lg:top-3 lg:w-[calc(100%-2rem)] lg:max-w-7xl lg:rounded-2xl lg:border-[#E7E7EB] lg:shadow-[0_8px_24px_-16px_rgba(36,33,42,0.10)] lg:mx-auto ${currentPath === '/' ? 'yuku-home-desktop-navbar' : ''}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Bar 3-Zone Contract: Brand — Links — 1 Primary Action */}
        <div className="flex items-center justify-between gap-4 xl:gap-6 h-14 min-[376px]:h-14 min-[431px]:h-[60px] lg:h-16 min-[1440px]:h-[76px]">
          {/* Zone 1: Single Brand Element */}
          <div className="shrink-0 flex items-center">
            <BrandLogo
              size="md"
              showTagline={false}
              className="[&>img]:h-[46px]"
              onClick={() => handleLinkClick('/')}
            />
          </div>

          {/* Zone 2: 4-5 Concise Single-line Nav Links (Desktop) */}
          <nav className="hidden lg:flex items-center gap-2 xl:gap-4 2xl:gap-6 text-[12px] xl:text-[13px] 2xl:text-sm font-semibold text-[#81758E] min-w-0">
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
                      ? 'text-blue-700 font-bold'
                      : 'hover:text-[#8B5CF6] text-slate-600'
                  }`}
                >
                  {link.label}

                </button>
              );
            })}
          </nav>

          {/* Zone 3: Shared notification + responsive account actions */}
          <div className="flex items-center gap-2 lg:gap-3 shrink-0">
            {currentUser && (
              <NotificationBell
                userId={currentUser.id}
                userRole={userRole}
                onNavigate={handleLinkClick}
              />
            )}
            <div className="hidden lg:flex items-center gap-3">
            {currentUser ? (
              <div className="flex items-center gap-2.5">
                {adminWorkspaceAvailable && (
                  <button
                    onClick={() => handleLinkClick('/admin')}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors hidden xl:flex items-center gap-1.5 cursor-pointer ${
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
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors hidden 2xl:flex items-center gap-1.5 cursor-pointer ${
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
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors hidden xl:flex items-center gap-1.5 cursor-pointer ${
                      currentPath === '/dashboard-talent'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-[#F4F4F6] text-blue-700 border-[#DDCCFF] hover:bg-[#EEE5FF]'
                    }`}
                    title="Buka Dashboard Talent"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Dashboard Talent</span>
                  </button>
                )}

{currentUser && (
                <button
                  onClick={() => handleLinkClick('/merchant-center')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors hidden 2xl:flex items-center gap-1.5 cursor-pointer ${
                    currentPath === '/merchant-center'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-[#F4F4F6] text-blue-700 border-[#DDCCFF] hover:bg-[#EEE5FF]'
                  }`}
                  title="Kelola atau daftarkan bisnis Merchant Partner"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{merchantWorkspaceAvailable ? 'Merchant Center' : 'Daftarkan Bisnis'}</span>
                </button>
                )}

                {currentUser && (
                  <button
                    onClick={() => handleLinkClick(professionalWorkspaceRoute)}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors hidden 2xl:flex items-center gap-1.5 cursor-pointer ${
                      currentPath === '/daftar-jasa-profesional'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-[#F4F4F6] text-blue-700 border-[#DDCCFF] hover:bg-[#EEE5FF]'
                    }`}
                    title="Lihat status dan riwayat pengajuan jasa profesional"
                  >
                    <ShoppingBag className="w-3.5 h-3.5 text-blue-600" />
                    <span>{professionalWorkspaceLabel}</span>
                  </button>
                )}

                {customerAvailable && (
                  <>
                    <button
                      onClick={() => handleLinkClick('/riwayat-booking')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors hidden xl:flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        currentPath === '/riwayat-booking'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                      title="Lihat riwayat booking dan status pesanan customer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 text-slate-500" />
                      <span>Pesanan Saya</span>
                    </button>

                    <button
                      onClick={() => handleLinkClick('/verifikasi-ktp')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors hidden 2xl:flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        currentPath === '/verifikasi-ktp'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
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
                    className="flex items-center gap-2 px-3 py-1.5 bg-[#F4F4F6] hover:bg-[#F4F4F6] border border-[#E7E7EB] rounded-lg transition-colors cursor-pointer"
                    aria-expanded={isAccountMenuOpen}
                    aria-haspopup="menu"
                  >
                    <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-xs font-bold text-blue-700 max-w-[120px] truncate">
                      {displayName}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-blue-600 transition-transform ${
                        isAccountMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isAccountMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-3 w-56 bg-white/90 backdrop-blur-2xl rounded-2xl border border-[#E7E7EB] shadow-[0_18px_44px_-24px_rgba(36,33,42,0.16)] ring-1 ring-[#E7E7EB] py-2 z-50"
                    >
                      <div className="px-3.5 py-2 border-b border-slate-100">
                        <div className="text-xs font-bold text-slate-900 truncate">{displayName}</div>
                        <div className="text-[11px] text-slate-500 truncate">{currentUser.email}</div>
                      </div>

                      <div className="py-1">
                        {talentWorkspaceAvailable && (
                          <button type="button" role="menuitem" onClick={() => handleLinkClick('/profil-talent')} className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${currentPath === '/profil-talent' ? 'bg-[#F4F4F6] text-blue-700 font-bold' : 'text-slate-700 hover:bg-slate-50'}`}>
                            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                            <span>Profil Talent</span>
                          </button>
                        )}
                        {customerAvailable && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleLinkClick('/profil-saya')}
                            className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                              currentPath === '/profil-saya' ? 'bg-[#F4F4F6] text-blue-700 font-bold' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <User className="w-3.5 h-3.5 text-blue-600" />
                            <span>{talentWorkspaceAvailable ? 'Ruang Customer' : 'Profil Saya'}</span>
                          </button>
                        )}
                        {adminWorkspaceAvailable && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/admin')}
                          className="xl:hidden w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer text-slate-700 hover:bg-slate-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                          <span>Admin Panel</span>
                        </button>
                        )}
                        {talentWorkspaceAvailable && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/dashboard-talent')}
                          className="xl:hidden w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer text-slate-700 hover:bg-slate-50"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                          <span>Dashboard Talent</span>
                        </button>
                        )}
                        {accessSnapshot?.capabilities.talent?.status === 'pending_review' && (
                        <button type="button" role="menuitem" onClick={() => handleLinkClick('/status-pendaftaran-talent')} className="xl:hidden w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 text-slate-700 hover:bg-slate-50">
                          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                          <span>Status Pendaftaran Talent</span>
                        </button>
                        )}
                        {customerAvailable && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/riwayat-booking')}
                          className="xl:hidden w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer text-slate-700 hover:bg-slate-50"
                        >
                          <ShoppingBag className="w-3.5 h-3.5 text-blue-600" />
                          <span>Pesanan Saya</span>
                        </button>
                        )}
                        {adminAccess?.isSuperAdmin && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/admin/merchant-partners')}
                          className="2xl:hidden w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer text-slate-700 hover:bg-slate-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                          <span>Review Merchant</span>
                        </button>
                        )}
{currentUser && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/merchant-center')}
                          className="2xl:hidden w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer text-slate-700 hover:bg-slate-50"
                        >
                          <Store className="w-3.5 h-3.5 text-blue-600" />
                          <span>{accessSnapshot?.capabilities.merchantMemberships.length ? 'Merchant Center' : 'Daftarkan Bisnis'}</span>
                        </button>
                )}
                        {currentUser && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/daftar-jasa-profesional')}
                          className="2xl:hidden w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer text-slate-700 hover:bg-slate-50"
                        >
                          <ShoppingBag className="w-3.5 h-3.5 text-blue-600" />
                          <span>Pengajuan Profesional</span>
                        </button>
                        )}
                        {customerAvailable && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/verifikasi-ktp')}
                          className="2xl:hidden w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer text-slate-700 hover:bg-slate-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Verifikasi KTP</span>
                        </button>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleLinkClick('/ganti-sandi')}
                          className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                            currentPath === '/ganti-sandi'
                              ? 'bg-[#F4F4F6] text-blue-700 font-bold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5 text-blue-600" />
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
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-blue-700 transition-colors cursor-pointer"
                >
                  Masuk
                </button>

                <button
                  onClick={() => handleLinkClick('/register')}
                  className="min-h-11 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs hover:shadow transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Gabung YUKU</span>
                </button>
              </>
            )}
            </div>

          </div>
        </div>
      </div>
    </header>
  );
};

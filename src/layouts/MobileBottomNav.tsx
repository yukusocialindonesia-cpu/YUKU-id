import React, { useState } from 'react';
import { Home, Search, MoreHorizontal, User, Users, X, LogOut, ShieldCheck, ShoppingBag, Store, KeyRound, Sparkles, CircleHelp, FileText, Info } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AppRoute } from '../types/navigation';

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
 * Navigasi bawah yang menempel penuh pada tepi layar HP.
 * Tujuan menu mengikuti capability snapshot, dengan fallback ke role lama.
 */
export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ currentPath, onNavigate, isNativeApp = false }) => {
  const { user, role, accessSnapshot, isAuthLoading, signOut } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const loggedIn = Boolean(user);
  const icon = 'block h-[22px] w-[22px] shrink-0';
  const customerAvailable = accessSnapshot?.capabilities.customer.available ?? (role === 'customer' || role === 'talent');
  const talentWorkspaceAvailable = accessSnapshot
    ? accessSnapshot.capabilities.talent?.status === 'approved'
    : role === 'talent';
  const profileRoute: AppRoute | null = !loggedIn
    ? '/login'
    : role === 'admin'
      ? '/admin'
      : talentWorkspaceAvailable
        ? '/dashboard-talent'
        : customerAvailable
          ? '/profil-saya'
          : accessSnapshot?.capabilities.professionalProvider
            ? '/daftar-jasa-profesional'
            : accessSnapshot?.capabilities.merchantMemberships.some((membership) => membership.status === 'active')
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
    { label: 'Beranda', route: '/', icon: <Home className={icon} strokeWidth={2} />, onPress: () => onNavigate('/') },
    { label: 'Jelajah', route: '/talent', icon: <Search className={icon} strokeWidth={2} />, onPress: () => onNavigate('/talent') },
    { label: 'Komunitas', route: '/komunitas', icon: <Users className={icon} strokeWidth={2} />, onPress: () => onNavigate('/komunitas') },
    {
      label: 'Menu',
      route: null,
      icon: <MoreHorizontal className={icon} strokeWidth={2} />,
      onPress: () => setIsMenuOpen(true),
    },
    { label: 'Profil', route: profileRoute, icon: <User className={icon} strokeWidth={2} />, onPress: openProfile },
  ];

  const navShell = isNativeApp
    ? 'yuku-app-bottom-nav relative isolate fixed inset-x-0 bottom-0 z-50 w-full max-w-none rounded-t-[26px] rounded-b-none border-x-0 border-b-0 border-t border-[#E8DDF1] bg-gradient-to-b from-white via-white to-[#FBF8FF] shadow-[0_-9px_28px_rgba(65,31,97,0.12),inset_0_1px_0_rgba(255,255,255,0.95)] px-2 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+24px)]'
    : 'yuku-app-bottom-nav relative isolate lg:hidden fixed inset-x-0 bottom-0 z-50 w-full max-w-none rounded-t-[26px] rounded-b-none border-x-0 border-b-0 border-t border-[#E8DDF1] bg-gradient-to-b from-white via-white to-[#FBF8FF] shadow-[0_-9px_28px_rgba(65,31,97,0.12),inset_0_1px_0_rgba(255,255,255,0.95)] px-2 pt-1.5 pb-[calc(env(safe-area-inset-bottom)+6px)]';

  if (isAuthLoading) {
    return (
      <nav aria-hidden="true" className={navShell}>
        <div className="grid min-h-[48px] grid-cols-5" />
      </nav>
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
    ...(role === 'admin' ? [{ label: 'Panel Admin', path: '/admin' as AppRoute, icon: <ShieldCheck className="h-4 w-4" /> }] : []),
    ...(accessSnapshot?.capabilities.talent?.status === 'approved' || (!accessSnapshot && role === 'talent')
      ? [{ label: 'Dashboard Talent', path: '/dashboard-talent' as AppRoute, icon: <Sparkles className="h-4 w-4" /> }] : []),
    ...(customerAvailable ? [
      { label: 'Riwayat Booking', path: '/riwayat-booking' as AppRoute, icon: <ShoppingBag className="h-4 w-4" /> },
      { label: 'Verifikasi e-KTP', path: '/verifikasi-ktp' as AppRoute, icon: <ShieldCheck className="h-4 w-4" /> },
    ] : []),
    ...(loggedIn ? [
      { label: accessSnapshot?.capabilities.merchantMemberships.length ? 'Merchant Center' : 'Daftarkan Bisnis', path: '/merchant-center' as AppRoute, icon: <Store className="h-4 w-4" /> },
      ...(accessSnapshot?.capabilities.professionalProvider ? [{ label: 'Pengajuan Jasa Profesional', path: '/daftar-jasa-profesional' as AppRoute, icon: <ShoppingBag className="h-4 w-4" /> }] : []),
      { label: 'Ganti Kata Sandi', path: '/ganti-sandi' as AppRoute, icon: <KeyRound className="h-4 w-4" /> },
    ] : []),
    { label: 'Jasa Profesional', path: '/jasa-profesional', icon: <ShoppingBag className="h-4 w-4" /> },
    { label: 'Merchant Partner', path: '/merchant-partner', icon: <Store className="h-4 w-4" /> },
    { label: 'Cara Kerja', path: '/cara-kerja', icon: <CircleHelp className="h-4 w-4" /> },
    { label: 'Pusat Bantuan', path: '/bantuan', icon: <CircleHelp className="h-4 w-4" /> },
    { label: 'FAQ', path: '/faq', icon: <FileText className="h-4 w-4" /> },
    { label: 'Tentang YUKU', path: '/tentang', icon: <Info className="h-4 w-4" /> },
    { label: 'Syarat & Ketentuan', path: '/syarat-ketentuan', icon: <FileText className="h-4 w-4" /> },
    { label: 'Kebijakan Privasi', path: '/kebijakan-privasi', icon: <FileText className="h-4 w-4" /> },
  ];

  return (
    <>
    {isMenuOpen && (
      <div className={`fixed inset-0 z-[60] ${isNativeApp ? '' : 'lg:hidden'}`} role="dialog" aria-modal="true" aria-label="Menu YUKU">
        <button type="button" aria-label="Tutup menu" onClick={() => setIsMenuOpen(false)} className="absolute inset-0 h-full w-full bg-[#1B1028]/40" />
        <section className="absolute inset-x-0 bottom-[calc(66px+env(safe-area-inset-bottom))] mx-auto flex max-h-[min(76dvh,640px)] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-[#E9DFFF] bg-[#FBF8FF] shadow-[0_-12px_40px_rgba(35,15,60,0.18)]">
          <div className="flex items-center justify-between border-b border-[#E9DFFF] px-4 py-3">
            <div>
              <p className="text-base font-extrabold text-[#35105F]">Menu YUKU</p>
              <p className="text-xs text-[#81758E]">{user?.user_metadata?.full_name || user?.email || 'Jelajahi layanan YUKU'}</p>
            </div>
            <button type="button" onClick={() => setIsMenuOpen(false)} aria-label="Tutup menu" className="flex h-10 w-10 items-center justify-center rounded-full text-[#6C1DC9] hover:bg-[#EEE5FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"><X className="h-5 w-5" /></button>
          </div>
          <div className="overflow-y-auto overscroll-contain p-3">
            <div className="grid grid-cols-2 gap-2">
              {menuLinks.map((link) => (
                <button key={link.path} type="button" onClick={() => go(link.path)} className="group flex min-h-12 items-center gap-2 rounded-xl border border-[#E9DFFF] bg-white px-3 py-2 text-left text-xs font-semibold text-[#4B286D] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#CDB2F5] hover:bg-[#F7F1FF] hover:shadow-[0_4px_12px_rgba(79,22,157,0.08)] active:scale-[0.98] motion-reduce:transform-none motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#7024C9] text-white transition-transform duration-200 group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">{link.icon}</span><span>{link.label}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 border-t border-[#E9DFFF] pt-3">
              {loggedIn ? (
                <button type="button" onClick={handleLogout} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FDECEF] px-4 text-sm font-bold text-[#B4233D] transition-all duration-200 hover:bg-[#FCE1E7] active:scale-[0.98] motion-reduce:transition-none"><LogOut className="h-4 w-4" />Keluar dari Akun</button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => go('/login')} className="min-h-12 rounded-xl border border-[#DCCAF5] bg-white text-sm font-bold text-[#53169D] transition-all duration-200 hover:bg-[#F7F1FF] active:scale-[0.98] motion-reduce:transition-none">Masuk</button>
                  <button type="button" onClick={() => go('/register')} className="min-h-12 rounded-xl bg-[#6C1DC9] text-sm font-bold text-white transition-all duration-200 hover:bg-[#5F17B7] hover:shadow-[0_4px_12px_rgba(95,23,183,0.2)] active:scale-[0.98] motion-reduce:transition-none">Daftar</button>
                  <button type="button" onClick={() => go('/daftar-talent')} className="col-span-2 min-h-11 rounded-xl bg-[#EEE5FF] text-sm font-semibold text-[#53169D] transition-all duration-200 hover:bg-[#E5D7FF] active:scale-[0.98] motion-reduce:transition-none">Gabung sebagai Talent</button>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    )}
    <nav aria-label="Navigasi utama YUKU" className={navShell}>
      <ul className="mx-auto grid w-full max-w-xl grid-cols-5 gap-1">
        {items.map((item) => {
          const active =
            item.route !== null &&
            (currentPath === item.route ||
              (item.route !== '/' && currentPath.startsWith(item.route)));
          const selected = active || (item.label === 'Menu' && isMenuOpen);
          const iconTone = item.label === 'Beranda'
            ? 'bg-gradient-to-br from-[#F1E8FF] to-[#E4D4FF] text-[#7024C9] shadow-[inset_0_1px_0_rgba(255,255,255,0.98),0_4px_9px_rgba(112,36,201,0.14)]'
            : item.label === 'Jelajah'
              ? 'bg-gradient-to-br from-[#EAF3FF] to-[#D7E8FF] text-[#3974D6] shadow-[inset_0_1px_0_rgba(255,255,255,0.98),0_4px_9px_rgba(57,116,214,0.14)]'
              : item.label === 'Komunitas'
                ? 'bg-gradient-to-br from-[#E5F7F3] to-[#CDEFE8] text-[#238B80] shadow-[inset_0_1px_0_rgba(255,255,255,0.98),0_4px_9px_rgba(35,139,128,0.14)]'
                : item.label === 'Profil'
                  ? 'bg-gradient-to-br from-[#FCEAF2] to-[#F8D6E6] text-[#C04B83] shadow-[inset_0_1px_0_rgba(255,255,255,0.98),0_4px_9px_rgba(192,75,131,0.14)]'
                  : 'bg-gradient-to-br from-[#8B4DE2] to-[#5F17B7] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_13px_rgba(95,23,183,0.28)]';

          return (
            <li key={item.label} className="min-w-0">
              <button
                type="button"
                aria-label={item.label === 'Menu' ? 'Buka menu lainnya' : item.label}
                onClick={item.onPress}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex min-h-[50px] w-full flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1 text-[10px] sm:text-[11px] font-semibold transition-all duration-200 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] focus-visible:ring-offset-1 ${
                  selected
                    ? 'bg-[#EEE5FF] text-[#4F169D]'
                    : 'text-[#81758E] hover:bg-[#F6F1FF] hover:text-[#8B5CF6]'
                }`}
              >
                <span className={`relative flex h-9 w-9 items-center justify-center rounded-[13px] transition-all duration-200 ease-out motion-reduce:transition-none group-active:scale-90 ${
                  iconTone
                } ${
                  selected
                    ? 'z-10 -translate-y-1 scale-[1.08] ring-2 ring-white shadow-[0_8px_16px_rgba(65,31,97,0.18)]'
                    : 'scale-100 group-hover:-translate-y-0.5 group-hover:scale-105'
                }`}>
                  {item.icon}
                </span>
                <span className={`max-w-full truncate leading-none transition-all duration-200 motion-reduce:transition-none ${selected ? "font-extrabold tracking-[0.01em] text-[#53169D]" : ""}`}>{item.label}</span>
                <span aria-hidden="true" className={`h-[3px] rounded-full transition-all duration-200 motion-reduce:transition-none ${
                  selected ? 'mt-0.5 w-4 bg-[#7024C9]' : 'mt-0.5 w-0 bg-transparent'
                }`} />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
    </>
  );
};

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { LazyMotion, m, useReducedMotion } from 'motion/react';
import { RefreshCw } from 'lucide-react';
import { NativeHomeHero } from '../components/home/NativeHomeHero';
import { ServiceModeSection } from '../components/home/ServiceModeSection';
import { PromoCarousel } from '../components/home/PromoCarousel';
import { ActivityCategories } from '../components/home/ActivityCategories';
import { ProfessionalServicesSection } from '../components/home/ProfessionalServicesSection';
import { FeaturedTalentSection } from '../components/home/FeaturedTalentSection';
import { AppRoute } from '../types/navigation';
import { ActivityCategoryId } from '../types/talent';
import { PromotionRow } from '../types/database';
import { fetchPromotionsFromSupabase } from '../utils/supabaseMarketplace';
import { HomeHeader } from '../components/home/HomeHeader';
import { HomeMerchantCarousel } from '../components/home/HomeMerchantCarousel';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

interface HomePageProps {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
  isActive?: boolean;
}

const HOME_APPEARANCE_CACHE_KEY = 'yuku_home_appearance_cache_v1';

const DEFAULT_HOME_APPEARANCE = {
  home_bg_mode: 'color',
  home_bg_color: '#6819C8',
  home_bg_image_path: null as string | null,
  home_bg_overlay: 48,
  home_bg_position: 'center',
  home_bg_x: 50,
  home_bg_y: 50,
  home_bg_zoom: 100,
  home_eyebrow: '',
  home_title: '',
  home_description: '',
  home_cta_text: 'Mulai jelajah Teman Aktivitas',
  home_search_placeholder: 'Cari aktivitas atau kota',
  home_text_color: '#FFFFFF',
  home_text_align: 'left' as 'left' | 'center',
  home_text_width: 420,
  home_title_size: 32,
  home_description_size: 12,
  home_content_offset_y: 0,
};

function readHomeAppearanceCache() {
  try {
    const raw = window.localStorage.getItem(HOME_APPEARANCE_CACHE_KEY);
    if (!raw) return DEFAULT_HOME_APPEARANCE;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return DEFAULT_HOME_APPEARANCE;
    const cached = { ...DEFAULT_HOME_APPEARANCE, ...parsed };
    if (typeof cached.home_bg_color === 'string' && cached.home_bg_color.toUpperCase() === '#1769D2') {
      cached.home_bg_color = '#6819C8';
    }
    return cached;
  } catch {
    return DEFAULT_HOME_APPEARANCE;
  }
}

function writeHomeAppearanceCache(value: typeof DEFAULT_HOME_APPEARANCE) {
  try {
    window.localStorage.setItem(HOME_APPEARANCE_CACHE_KEY, JSON.stringify(value));
  } catch {
    // Cache is optional; the live Supabase settings remain the source of truth.
  }
}

/**
 * Native Beranda scrolls inside MainLayout's <main>; the regular web page
 * scrolls the document. Read the active scrollport so pull-to-refresh only
 * starts when the actual content area is at its top.
 */
function getHomeScrollTop(): number {
  // Both native Android and mobile web Beranda scroll inside the shell's main.
  const homeMain = document.querySelector<HTMLElement>('.yuku-app-shell.yuku-route-home > main');
  if (homeMain) return homeMain.scrollTop;

  return document.scrollingElement?.scrollTop ?? window.scrollY;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, isActive = true }) => {
  const reduceMotion = useReducedMotion();
  const { user, role } = useAuth();
  const [homeAppearance, setHomeAppearance] = useState(readHomeAppearanceCache);
  const homeBackgroundImageUrl = homeAppearance.home_bg_mode === 'image' && homeAppearance.home_bg_image_path
    ? supabase.storage.from('branding').getPublicUrl(homeAppearance.home_bg_image_path).data.publicUrl
    : null;
  const homeBackground = homeBackgroundImageUrl
    ? `linear-gradient(rgba(20, 5, 40, ${homeAppearance.home_bg_overlay / 100}), rgba(20, 5, 40, ${homeAppearance.home_bg_overlay / 100})), url("${homeBackgroundImageUrl}")`
    : homeAppearance.home_bg_color;
  // Mobile hero artwork belongs to the rounded banner card, not the full-width purple stage.
  const homeBackgroundStyle = { '--yuku-home-background': homeBackground, '--yuku-home-stage-background': homeAppearance.home_bg_color, '--yuku-home-header-background': homeAppearance.home_bg_color, '--yuku-home-text-color': homeAppearance.home_text_color, '--yuku-home-background-position': `${homeAppearance.home_bg_x}% ${homeAppearance.home_bg_y}%`, '--yuku-home-background-zoom': String(homeAppearance.home_bg_zoom / 100), '--yuku-home-text-align': homeAppearance.home_text_align, '--yuku-home-text-width': homeAppearance.home_text_width + 'px', '--yuku-home-title-size': homeAppearance.home_title_size + 'px', '--yuku-home-description-size': homeAppearance.home_description_size + 'px', '--yuku-home-content-offset-y': homeAppearance.home_content_offset_y + 'px' } as React.CSSProperties;
  const [isHomeHeaderScrolled, setIsHomeHeaderScrolled] = useState(false);
  useEffect(() => {
    if (!isActive) return;
    // Android scrolls inside MainLayout's main; mobile web scrolls the document.
    // Keep native iOS on its existing header behavior.
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() !== 'android') return;

    // Beranda uses the shell's <main> as its scrollport on Android and mobile web.
    const homeMain = document.querySelector<HTMLElement>('.yuku-app-shell.yuku-route-home > main');
    const updateHeader = () => {
      const scrollTop = homeMain
        ? homeMain.scrollTop
        : (document.scrollingElement?.scrollTop ?? window.scrollY);
      setIsHomeHeaderScrolled(scrollTop > 8);
    };

    updateHeader();
    if (homeMain) {
      homeMain.addEventListener('scroll', updateHeader, { passive: true });
      return () => homeMain.removeEventListener('scroll', updateHeader);
    }

    window.addEventListener('scroll', updateHeader, { passive: true });
    return () => window.removeEventListener('scroll', updateHeader);
  }, [isActive]);
  // Native apps keep the mobile composition at every viewport. Browser tablets
  // keep their compact adaptive composition through 1023px. Chrome's desktop-site
  // mode on a phone is detected separately so its ~980px layout viewport gets
  // the complete desktop homepage instead of the tablet composition.
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    Capacitor.isNativePlatform()
      || (typeof window !== 'undefined'
        && window.matchMedia('(max-width: 1023px)').matches
        && !document.documentElement.classList.contains('yuku-desktop-site-on-phone'))
  );
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    const media = window.matchMedia('(max-width: 1023px)');
    const updateViewport = () => setIsMobileViewport(
      media.matches && !document.documentElement.classList.contains('yuku-desktop-site-on-phone')
    );
    updateViewport();
    media.addEventListener('change', updateViewport);
    window.addEventListener('resize', updateViewport, { passive: true });
    return () => {
      media.removeEventListener('change', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, []);
  // Keep mobile and native-app page transitions immediate; reveal motion is desktop-only.
  const reveal = (delay = 0) => reduceMotion || isMobileViewport ? {} : {
    initial: { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.12 },
    transition: { duration: 0.48, delay, ease: 'easeOut' as const },
  };
  // A genuine transparent PNG uploaded from Admin is automatically rendered as a foreground cut-out.
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [isLoadingPromotions, setIsLoadingPromotions] = useState(true);
  const promoSectionRef = useRef<HTMLDivElement | null>(null);
  const touchStartY = useRef<number | null>(null);
  const pullDistance = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [pullOffset, setPullOffset] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const refreshPendingRef = useRef<{ key: number; pending: Set<string> } | null>(null);
  const completeRefreshTask = useCallback((task: string, key: number) => {
    const current = refreshPendingRef.current;
    if (!current || current.key !== key) return;
    current.pending.delete(task);
    if (current.pending.size === 0) {
      refreshPendingRef.current = null;
      setRefreshing(false);
    }
  }, []);
  const [androidSearchQuery, setAndroidSearchQuery] = useState('');

  const handleTouchStart = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (getHomeScrollTop() > 0 || refreshing) {
      touchStartY.current = null;
      return;
    }
    touchStartY.current = event.touches[0]?.clientY ?? null;
    pullDistance.current = 0;
  }, [refreshing]);

  const handleTouchMove = useCallback((event: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartY.current === null || getHomeScrollTop() > 0 || refreshing) return;
    const distance = (event.touches[0]?.clientY ?? touchStartY.current) - touchStartY.current;
    pullDistance.current = Math.max(0, Math.min(distance, 130));
    setPullOffset(pullDistance.current);
  }, [refreshing]);

  const handleTouchEnd = useCallback(() => {
    const shouldRefresh = touchStartY.current !== null && pullDistance.current >= 85 && getHomeScrollTop() <= 0 && !refreshing;
    touchStartY.current = null;
    pullDistance.current = 0;
    setPullOffset(0);
    if (!shouldRefresh) return;
    const nextKey = refreshKey + 1;
    refreshPendingRef.current = {
      key: nextKey,
      pending: new Set(['appearance', 'categories', 'talents']),
    };
    setRefreshing(true);
    setRefreshKey(nextKey);
  }, [refreshKey, refreshing]);

  useEffect(() => {
    if (!isActive) return;
    let isMounted = true;
    const loadHomeAppearance = async () => {
      try {
        const { data, error } = await (supabase as any).from('site_branding')
          .select('home_bg_mode, home_bg_color, home_bg_image_path, home_bg_position, home_bg_x, home_bg_y, home_bg_zoom, home_bg_overlay, home_eyebrow, home_title, home_description, home_cta_text, home_search_placeholder, home_text_color, home_text_align, home_text_width, home_title_size, home_description_size, home_content_offset_y')
          .eq('id', true).maybeSingle();
        if (!isMounted || error || !data) return;
        const nextAppearance = { ...DEFAULT_HOME_APPEARANCE, ...data };
        if (typeof nextAppearance.home_bg_color === 'string' && nextAppearance.home_bg_color.toUpperCase() === '#1769D2') {
          nextAppearance.home_bg_color = '#6819C8';
        }
        setHomeAppearance(nextAppearance);
        writeHomeAppearanceCache(nextAppearance);
      } catch (error) {
        console.warn('YUKU: gagal memperbarui tampilan Beranda.', error);
      } finally {
        if (isMounted && refreshKey > 0) completeRefreshTask('appearance', refreshKey);
      }
    };
    void loadHomeAppearance();
    return () => { isMounted = false; };
  }, [completeRefreshTask, isActive, refreshKey]);

  useEffect(() => {
    if (!isActive) return;
    let isMounted = true;
    setIsLoadingPromotions(true);

    // Promotions are a small, public catalogue query. Load them when Home is
    // activated instead of waiting for an observer attached to a lazy section:
    // on native/mobile navigation that observer can miss its target and leave
    // the carousel permanently empty or loading.
    const loadPromotions = async () => {
      try {
        const data = await fetchPromotionsFromSupabase();
        if (isMounted) setPromotions(data);
      } catch (error) {
        console.warn('Promosi Beranda tidak dapat dimuat:', error);
        if (isMounted) setPromotions([]);
      } finally {
        if (isMounted) setIsLoadingPromotions(false);
      }
    };

    void loadPromotions();

    return () => {
      isMounted = false;
    };
  }, [isActive, refreshKey]);

  const handleSelectCategory = (categoryId: ActivityCategoryId) => {
    onNavigate('/talent', { activity: categoryId });
  };

  const handleSelectTalent = (talentId: string) => {
    onNavigate('/talent/:id', { id: talentId });
  };

  return (
    <LazyMotion features={() => import('../lib/motionFeatures').then((module) => module.default)}>
    <div
      className="yuku-app-home yuku-home-feed relative isolate flex w-full min-w-0 min-h-screen flex-col gap-1 overflow-x-clip bg-white text-[#24212A]"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <HomeHeader
        userId={user?.id ?? null}
        userRole={role}
        onNavigate={onNavigate}
        scrolled={isHomeHeaderScrolled}
        showNotifications={isActive && isMobileViewport}
        searchValue={androidSearchQuery}
        onSearchValueChange={setAndroidSearchQuery}
        onSearch={() => onNavigate('/talent', androidSearchQuery.trim() ? { search: androidSearchQuery.trim() } : {})}
        searchPlaceholder={homeAppearance.home_search_placeholder}
      />

      <div className="yuku-home-purple-stage" style={homeBackgroundStyle}>
      <NativeHomeHero
        settings={homeAppearance}
        backgroundImageUrl={homeBackgroundImageUrl}
        backgroundPosition={`${homeAppearance.home_bg_x}% ${homeAppearance.home_bg_y}%`}
        searchValue={androidSearchQuery}
        onSearchValueChange={setAndroidSearchQuery}
        onSearch={() => onNavigate('/talent', androidSearchQuery.trim() ? { search: androidSearchQuery.trim() } : {})}
      />
      {(pullOffset > 0 || refreshing) && (
        <div className={`pointer-events-none flex items-center justify-center gap-2 overflow-hidden text-[11px] font-semibold text-[#6819C8] transition-[height] duration-100 ${Capacitor.getPlatform() === 'android' ? 'absolute left-1/2 top-1/2 z-30 w-max max-w-[calc(100%-32px)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 bg-white/90 px-4 shadow-lg backdrop-blur-sm' : ''}`} style={{ height: `${refreshing ? 42 : Math.min(pullOffset * 0.65, 42)}px` }} role="status" aria-live="polite">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} style={{ transform: refreshing ? undefined : `rotate(${Math.min(pullOffset * 2, 180)}deg)` }} />
          {!refreshing && (pullOffset >= 85 ? 'Lepaskan untuk refresh' : 'Tarik untuk refresh')}
        </div>
      )}

      </div>

      {/* Mode pilihan berdiri di feed putih setelah hero. Jangan letakkan di
          dalam stage karena layer fade dekoratif hero dapat menutup kartu mode. */}
      <m.div {...reveal(0.03)} className="yuku-home-section yuku-home-mode pt-0">
        <ServiceModeSection isCompact={isMobileViewport} onSelectMode={(mode) => onNavigate('/talent', { mode })} />
      </m.div>

      <m.div {...reveal(0.04)} className="yuku-home-section yuku-home-categories pb-2 sm:pb-4">
        <ActivityCategories isMobileViewport={isMobileViewport} onSelectCategory={handleSelectCategory} onViewAll={() => onNavigate('/talent')} refreshKey={refreshKey} onRefreshComplete={completeRefreshTask} isActive={isActive} />
      </m.div>

      <m.div {...reveal(0.08)} className="yuku-home-section yuku-home-featured">
        <FeaturedTalentSection
          onSelectTalent={handleSelectTalent}
          onViewAllClick={() => onNavigate('/talent')}
          refreshKey={refreshKey}
          onRefreshComplete={completeRefreshTask}
        />
      </m.div>

      <m.div {...reveal(0.1)} className="yuku-home-section yuku-home-professional-section"><ProfessionalServicesSection refreshKey={refreshKey} onViewAll={() => onNavigate('/jasa-profesional')} /></m.div>

      <m.div {...reveal(0.11)} className="yuku-home-section yuku-home-merchants">
        <HomeMerchantCarousel onNavigate={onNavigate} />
      </m.div>

      <m.div {...reveal(0.12)} ref={promoSectionRef} className="yuku-home-section yuku-home-promo-section">
        <PromoCarousel
          promotions={promotions}
          isLoading={isLoadingPromotions}
          onNavigate={onNavigate}
        />
      </m.div>

      <m.div {...reveal(0.115)} className="yuku-home-section px-4 py-3 sm:px-6">
        <section aria-label="Pendaftaran Mitra YUKU" className="flex items-center justify-between gap-3 rounded-2xl border border-[#E8DDF8] bg-white px-4 py-3 shadow-sm">
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-[#53169D]">Punya usaha?</h2>
            <p className="mt-0.5 text-[11px] leading-snug text-[#77747F]">Gabung sebagai Mitra YUKU dan kenalkan bisnismu.</p>
          </div>
          <button type="button" onClick={() => { if (user) { onNavigate('/merchant-center'); return; } try { localStorage.setItem('yuku_onboarding_intent', 'merchant_partner'); } catch {} onNavigate('/register'); }} className="inline-flex shrink-0 items-center justify-center rounded-xl bg-[#6819C8] px-3.5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#53169D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6819C8] focus-visible:ring-offset-2">
            Daftar Mitra
          </button>
        </section>
      </m.div>

      <m.nav aria-label="Informasi dan bantuan YUKU" className="mx-3 mb-5 mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl border border-[#E8DDF8] bg-white px-3 py-3 text-[10px] font-semibold text-[#765C91]">
        <button type="button" onClick={() => onNavigate('/jasa-profesional')} className="transition hover:text-[#6819C8]">Jasa Profesional</button>
        <button type="button" onClick={() => onNavigate('/merchant-partner')} className="transition hover:text-[#6819C8]">Mitra YUKU</button>
        <button type="button" onClick={() => onNavigate('/cara-kerja')} className="transition hover:text-[#6819C8]">Cara Kerja</button>
        <button type="button" onClick={() => onNavigate('/daftar-talent')} className="transition hover:text-[#6819C8]">Jadi Talent</button>
        <button type="button" onClick={() => onNavigate('/download')} className="transition hover:text-[#6819C8]">Download Aplikasi</button>
        <button type="button" onClick={() => onNavigate('/tentang')} className="transition hover:text-[#6819C8]">Tentang YUKU</button>
        <button type="button" onClick={() => onNavigate('/faq')} className="transition hover:text-[#6819C8]">FAQ</button>
        <button type="button" onClick={() => onNavigate('/bantuan')} className="transition hover:text-[#6819C8]">Pusat Bantuan</button>
        <button type="button" onClick={() => onNavigate('/syarat-ketentuan')} className="transition hover:text-[#6819C8]">Syarat & Ketentuan</button>
        <button type="button" onClick={() => onNavigate('/kebijakan-privasi')} className="transition hover:text-[#6819C8]">Kebijakan Privasi</button>
      </m.nav>
    </div>
    </LazyMotion>
  );
};
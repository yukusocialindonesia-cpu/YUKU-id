import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { motion, useReducedMotion } from 'motion/react';
import { Search, RefreshCw } from 'lucide-react';
import { HeroSection } from '../components/home/HeroSection';
import { ServiceModeSection } from '../components/home/ServiceModeSection';
import { PromoCarousel } from '../components/home/PromoCarousel';
import { ActivityCategories } from '../components/home/ActivityCategories';
import { ProfessionalServicesSection } from '../components/home/ProfessionalServicesSection';
import { FeaturedTalentSection } from '../components/home/FeaturedTalentSection';
import { AppRoute } from '../types/navigation';
import { ActivityCategoryId } from '../types/talent';
import { HomeHeader } from '../components/home/HomeHeader';
import { useAuth } from '../contexts/AuthContext';
import { HeroSlideRow, PromotionRow } from '../types/database';
import { fetchHeroSlidesFromSupabase, fetchPromotionsFromSupabase } from '../utils/supabaseMarketplace';
import { supabase } from '../lib/supabase';

interface HomePageProps {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
  isActive?: boolean;
}

const MOBILE_HERO_SLIDES_CACHE_KEY = 'yuku_hero_slides_cache_v1';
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
  home_eyebrow: 'REAL FRIENDS. REAL MOMENTS.',
  home_title: 'Cari teman untuk setiap momen.',
  home_description: 'Aktivitas offline dan online, dengan teman pilihan.',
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
    return { ...DEFAULT_HOME_APPEARANCE, ...parsed };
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

/** Uploads marked by the admin only when the PNG really contains transparent pixels. */
function isTransparentPopoutUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    return /-popout\.png$/i.test(new URL(value, window.location.origin).pathname);
  } catch {
    return /-popout\.png(?:$|[?#])/i.test(value);
  }
}


/**
 * Native Beranda scrolls inside MainLayout's <main>; the regular web page
 * scrolls the document. Read the active scrollport so pull-to-refresh only
 * starts when the actual content area is at its top.
 */
function getHomeScrollTop(): number {
  const nativeMain = document.querySelector<HTMLElement>('.native-app .yuku-app-shell > main');
  if (nativeMain) return nativeMain.scrollTop;

  return document.scrollingElement?.scrollTop ?? window.scrollY;
}

function readMobileHeroSlidesCache(): HeroSlideRow[] {
  try {
    const raw = window.localStorage.getItem(MOBILE_HERO_SLIDES_CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HeroSlideRow[]) : [];
  } catch {
    return [];
  }
}

function writeMobileHeroSlidesCache(rows: HeroSlideRow[]) {
  try {
    if (rows.length > 0) window.localStorage.setItem(MOBILE_HERO_SLIDES_CACHE_KEY, JSON.stringify(rows));
    else window.localStorage.removeItem(MOBILE_HERO_SLIDES_CACHE_KEY);
  } catch {
    // Cache is optional; banner rendering must continue if storage is unavailable.
  }
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, isActive = true }) => {
  const reduceMotion = useReducedMotion();
  const { user, role } = useAuth();
  const [homeAppearance, setHomeAppearance] = useState(readHomeAppearanceCache);
  const homeBackground = homeAppearance.home_bg_mode === 'image' && homeAppearance.home_bg_image_path
    ? `linear-gradient(rgba(20, 5, 40, ${homeAppearance.home_bg_overlay / 100}), rgba(20, 5, 40, ${homeAppearance.home_bg_overlay / 100})), url("${supabase.storage.from('branding').getPublicUrl(homeAppearance.home_bg_image_path).data.publicUrl}")`
    : homeAppearance.home_bg_color;
  const homeBackgroundStyle = { '--yuku-home-background': homeBackground, '--yuku-home-header-background': homeAppearance.home_bg_color, '--yuku-home-text-color': homeAppearance.home_text_color, '--yuku-home-background-position': `${homeAppearance.home_bg_x}% ${homeAppearance.home_bg_y}%`, '--yuku-home-background-zoom': `${homeAppearance.home_bg_zoom}%`, '--yuku-home-text-align': homeAppearance.home_text_align, '--yuku-home-text-width': homeAppearance.home_text_width + 'px', '--yuku-home-title-size': homeAppearance.home_title_size + 'px', '--yuku-home-description-size': homeAppearance.home_description_size + 'px', '--yuku-home-content-offset-y': homeAppearance.home_content_offset_y + 'px' } as React.CSSProperties;
  const [isHomeHeaderScrolled, setIsHomeHeaderScrolled] = useState(false);
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;
    const scrollPort = document.querySelector<HTMLElement>('.native-app .yuku-app-shell > main');
    if (!scrollPort) return;
    const updateHeader = () => setIsHomeHeaderScrolled(scrollPort.scrollTop > 8);
    updateHeader();
    scrollPort.addEventListener('scroll', updateHeader, { passive: true });
    return () => scrollPort.removeEventListener('scroll', updateHeader);
  }, []);
  // Track viewport changes so only the hero variant for the current device is mounted.
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  );
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const updateViewport = () => setIsMobileViewport(media.matches);
    updateViewport();
    media.addEventListener('change', updateViewport);
    return () => media.removeEventListener('change', updateViewport);
  }, []);
  // Keep mobile and native-app page transitions immediate; reveal motion is desktop-only.
  const reveal = (delay = 0) => reduceMotion || isMobileViewport ? {} : {
    initial: { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.12 },
    transition: { duration: 0.48, delay, ease: 'easeOut' as const },
  };
  const [heroSlides, setHeroSlides] = useState<HeroSlideRow[]>(() => readMobileHeroSlidesCache());
  const [heroMode, setHeroMode] = useState<'homepage' | 'slide'>('homepage');
  const [heroSlidesLoaded, setHeroSlidesLoaded] = useState(false);
  const [mobileHeroActive, setMobileHeroActive] = useState(0);
  const [mobileHeroBrokenIds, setMobileHeroBrokenIds] = useState<string[]>([]);
  const mobileHeroTotal = heroSlides.length;
  const mobileHeroSlide = heroSlides[mobileHeroActive];
  const mobileHeroHasVisibleImage = Boolean(mobileHeroSlide && (mobileHeroSlide.mobile_image_url || mobileHeroSlide.image_url) && !mobileHeroBrokenIds.includes(mobileHeroSlide.id));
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
      pending: new Set(['appearance', 'heroMode', 'heroSlides', 'categories', 'talents']),
    };
    setRefreshing(true);
    setRefreshKey(nextKey);
  }, [refreshKey, refreshing]);

  useEffect(() => {
    if (mobileHeroActive >= mobileHeroTotal) setMobileHeroActive(0);
  }, [mobileHeroActive, mobileHeroTotal]);

  useEffect(() => {
    if (!isActive || !isMobileViewport || heroMode !== 'homepage' || mobileHeroTotal <= 1 || reduceMotion) return;
    const timer = window.setInterval(() => {
      setMobileHeroActive((current) => (current + 1) % mobileHeroTotal);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [isActive, mobileHeroTotal, reduceMotion, isMobileViewport, heroMode]);

  useEffect(() => {
    let isMounted = true;
    const loadHomeAppearance = async () => {
      try {
        const { data, error } = await (supabase as any).from('site_branding')
          .select('home_bg_mode, home_bg_color, home_bg_image_path, home_bg_position, home_bg_x, home_bg_y, home_bg_zoom, home_bg_overlay, home_eyebrow, home_title, home_description, home_cta_text, home_search_placeholder, home_text_color, home_text_align, home_text_width, home_title_size, home_description_size, home_content_offset_y')
          .eq('id', true).maybeSingle();
        if (!isMounted || error || !data) return;
        const nextAppearance = { ...DEFAULT_HOME_APPEARANCE, ...data };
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
  }, [completeRefreshTask, refreshKey]);

  useEffect(() => {
    let isMounted = true;
    const loadHeroMode = async () => {
      try {
        const { data, error } = await (supabase as any).from('site_branding').select('hero_mode').eq('id', true).maybeSingle();
        if (isMounted && !error && data?.hero_mode) setHeroMode(data.hero_mode === 'slide' ? 'slide' : 'homepage');
      } catch (error) {
        console.warn('YUKU: gagal memperbarui mode banner Beranda.', error);
      } finally {
        if (isMounted && refreshKey > 0) completeRefreshTask('heroMode', refreshKey);
      }
    };
    void loadHeroMode();
    return () => { isMounted = false; };
  }, [completeRefreshTask, refreshKey]);

  useEffect(() => {
    let isMounted = true;
    let requestInFlight = false;
    let hasLoaded = false;

    // Load active hero slides on mobile too: the compact mobile hero uses the first
    // admin-managed slide as its background image.
    const loadHeroSlides = async () => {
      if (requestInFlight || hasLoaded) return;
      requestInFlight = true;
      try {
        const rows = await fetchHeroSlidesFromSupabase();
        if (!isMounted) return;
        setHeroSlides(rows);
        writeMobileHeroSlidesCache(rows);
        hasLoaded = true;
      } catch (error) {
        // Keep the last known-good cache if Supabase is temporarily unavailable.
        console.warn('YUKU: gagal memuat banner Beranda; memakai cache.', error);
      } finally {
        requestInFlight = false;
        if (isMounted) {
          setHeroSlidesLoaded(true);
          if (refreshKey > 0) completeRefreshTask('heroSlides', refreshKey);
        }
      }
    };

    void loadHeroSlides();
    window.addEventListener('online', loadHeroSlides);
    return () => {
      isMounted = false;
      window.removeEventListener('online', loadHeroSlides);
    };
  }, [completeRefreshTask, refreshKey]);

  useEffect(() => {
    setIsLoadingPromotions(true);
    const target = promoSectionRef.current;
    if (!target) return;

    let isMounted = true;
    let hasLoaded = false;
    let observer: IntersectionObserver | null = null;

    const loadPromotions = async () => {
      if (hasLoaded) return;
      hasLoaded = true;
      try {
        const data = await fetchPromotionsFromSupabase();
        if (isMounted) setPromotions(data);
      } catch {
        if (isMounted) setPromotions([]);
      } finally {
        if (isMounted) setIsLoadingPromotions(false);
      }
    };

    if (typeof IntersectionObserver === 'undefined') {
      void loadPromotions();
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            void loadPromotions();
            observer?.disconnect();
          }
        },
        { rootMargin: '300px 0px' }
      );
      observer.observe(target);
    }

    return () => {
      isMounted = false;
      observer?.disconnect();
    };
  }, [refreshKey]);

  const handleSearch = (activity: string, city: string) => {
    onNavigate('/talent', { activity, city });
  };

  const handleSelectCategory = (categoryId: ActivityCategoryId) => {
    onNavigate('/talent', { activity: categoryId });
  };

  const handleSelectTalent = (talentId: string) => {
    onNavigate('/talent/:id', { id: talentId });
  };

  return (
    <div
      className="yuku-app-home yuku-home-feed relative isolate flex min-h-screen flex-col gap-1 overflow-x-clip bg-white text-[#24212A]"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <HomeHeader
        userId={user?.id ?? null}
        userRole={role}
        onNavigate={onNavigate}
        scrolled={Capacitor.getPlatform() === 'android' && isHomeHeaderScrolled}
      />

      <div className="yuku-home-purple-stage" style={homeBackgroundStyle}>
      {Capacitor.getPlatform() === 'android' && heroMode === 'homepage' && (
        <section className="yuku-android-home-hero" aria-label="Cari teman aktivitas" style={{ color: homeAppearance.home_text_color, textAlign: homeAppearance.home_text_align }}>
          <div className="yuku-android-home-copy" style={{ maxWidth: homeAppearance.home_text_width + 'px', margin: homeAppearance.home_text_align === 'center' ? '0 auto' : '0', transform: 'translateY(' + homeAppearance.home_content_offset_y + 'px)' }}>
            <p className="yuku-android-home-eyebrow">{homeAppearance.home_eyebrow}</p>
            <h1>{homeAppearance.home_title}</h1>
            <p className="yuku-android-home-description">{homeAppearance.home_description}</p>
          </div>
          <form
            className="yuku-android-home-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              onNavigate('/talent', androidSearchQuery.trim() ? { search: androidSearchQuery.trim() } : {});
            }}
          >
            <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
            <input
              type="search"
              value={androidSearchQuery}
              onChange={(event) => setAndroidSearchQuery(event.target.value)}
              placeholder={homeAppearance.home_search_placeholder}
              aria-label="Cari aktivitas atau kota"
            />
          </form>
          <button
            type="button"
            className="yuku-android-home-cta"
            onClick={() => onNavigate('/talent', androidSearchQuery.trim() ? { search: androidSearchQuery.trim() } : {})}
          >
            {homeAppearance.home_cta_text} <span aria-hidden="true">→</span>
          </button>
        </section>
      )}
      {(pullOffset > 0 || refreshing) && (
        <div className={`pointer-events-none flex items-center justify-center gap-2 overflow-hidden text-[11px] font-semibold text-[#6819C8] transition-[height] duration-100 ${Capacitor.getPlatform() === 'android' ? 'absolute left-1/2 top-1/2 z-30 w-max max-w-[calc(100%-32px)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 bg-white/90 px-4 shadow-lg backdrop-blur-sm' : ''}`} style={{ height: `${refreshing ? 42 : Math.min(pullOffset * 0.65, 42)}px` }} role="status" aria-live="polite">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} style={{ transform: refreshing ? undefined : `rotate(${Math.min(pullOffset * 2, 180)}deg)` }} />
          {!refreshing && (pullOffset >= 85 ? 'Lepaskan untuk refresh' : 'Tarik untuk refresh')}
        </div>
      )}
      {Capacitor.getPlatform() !== 'android' && isMobileViewport && heroMode === 'homepage' && <motion.section {...reveal(0)} className="px-3 pt-0 pb-1 lg:hidden">
        <div className="yuku-home-mobile-hero relative isolate rounded-[28px] bg-transparent">
          <div className="relative w-full overflow-hidden rounded-[28px] bg-[#3B1768]" style={{ background: "#FFFFFF" }}>
          {heroSlides.map((slide, index) => {
            // Only keep the active slide and its neighbors mounted; all slides share
            // the same viewport-sized box, so lazy images for every slide can load at once.
            const isNearActive = heroSlides.length <= 3
              || index === mobileHeroActive
              || index === (mobileHeroActive + 1) % heroSlides.length
              || index === (mobileHeroActive - 1 + heroSlides.length) % heroSlides.length;
            if (!isNearActive) return null;
            const imageUrl = slide.mobile_image_url || slide.image_url || '';
            const isActive = index === mobileHeroActive;
            const isPopoutSlide = isTransparentPopoutUrl(imageUrl);
            const isBroken = mobileHeroBrokenIds.includes(slide.id);
            if (!imageUrl || isBroken) return null;
            return (
              <img
                key={slide.id}
                src={imageUrl}
                alt=""
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 z-0 h-full w-full object-contain object-center transition-opacity duration-200 ${isPopoutSlide && isActive ? 'drop-shadow-[0_16px_22px_rgba(20,5,45,0.22)]' : ''} ${isActive ? 'opacity-100' : 'opacity-0'}`}
                loading={isActive ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={isActive ? 'high' : 'auto'}
                onError={() => setMobileHeroBrokenIds((ids) => ids.includes(slide.id) ? ids : [...ids, slide.id])}
              />
            );
          })}
            {!mobileHeroHasVisibleImage && heroSlidesLoaded && (
              <div className="absolute inset-0 z-10 flex flex-col justify-between bg-[#6418B8] p-5 text-white">
                <div>
                  <p className="mb-2 text-[9px] font-black tracking-[0.2em] text-white/75">YUKU SOCIAL</p>
                  <h2 className="max-w-[270px] text-[clamp(23px,6vw,30px)] font-black leading-[1.08] tracking-[-0.045em]">Cari teman untuk setiap momen.</h2>
                  <p className="mt-2 max-w-[250px] text-[11px] leading-relaxed text-white/85">Temukan teman aktivitas dan layanan pilihan dalam satu tempat.</p>
                </div>
                <span className="self-end rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[9px] font-bold tracking-wide text-white/85">REAL FRIENDS. REAL MOMENTS.</span>
              </div>
            )}
            {mobileHeroHasVisibleImage && <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16 bg-[#24103F]/55" />}
            {Capacitor.getPlatform() === 'android' && mobileHeroTotal > 1 && (
              <div className="absolute inset-x-0 bottom-[58px] z-20 flex items-center justify-center gap-1.5" role="group" aria-label="Pilih banner Beranda">
                {heroSlides.map((slide, index) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setMobileHeroActive(index)}
                    aria-label={`Tampilkan banner ${index + 1}`}
                    aria-current={index === mobileHeroActive ? "true" : undefined}
                    className={`h-1.5 rounded-full transition-all duration-200 ${index === mobileHeroActive ? "w-5 bg-white shadow-sm" : "w-1.5 bg-white/65"}`}
                  />
                ))}
              </div>
            )}
            <div className="absolute inset-x-0 bottom-3 z-20 flex flex-wrap items-center justify-center gap-2 px-2">
              <button type="button" onClick={() => onNavigate('/talent')} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/90 bg-white px-6 text-[12px] font-extrabold text-[#53169D] shadow-[0_5px_16px_rgba(28,10,48,0.22)] transition hover:bg-[#F7F0FF] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6819C8] focus-visible:ring-offset-2">
                Mulai Jelajah <Search className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </motion.section>}

      {(Capacitor.getPlatform() === 'android' ? heroMode === 'slide' : (!isMobileViewport || heroMode === 'slide')) && (
        <motion.div {...reveal(0.04)} className={`yuku-home-hero ${heroMode === 'slide' ? 'block' : 'hidden lg:block'}`}>
          <HeroSection
            onExploreClick={() => onNavigate('/talent')}
            onSearch={handleSearch}
            onRegisterCustomerClick={() => onNavigate('/register')}
            onSlideLinkClick={(path) => onNavigate(path as AppRoute)}
            slides={heroSlides}
            slidesLoaded={heroSlidesLoaded}
          />
        </motion.div>
      )}

      </div>

      <motion.div {...reveal(0.06)} className="yuku-home-section yuku-home-mode pt-0">
        <ServiceModeSection onSelectMode={(mode) => onNavigate('/talent', { mode })} />
      </motion.div>

      <motion.div {...reveal(0.04)} className="yuku-home-section yuku-home-categories pb-2 sm:pb-4">
        <ActivityCategories onSelectCategory={handleSelectCategory} refreshKey={refreshKey} onRefreshComplete={completeRefreshTask} />
      </motion.div>

      <motion.div {...reveal(0.08)} className="yuku-home-section yuku-home-featured">
        <FeaturedTalentSection
          onSelectTalent={handleSelectTalent}
          onViewAllClick={() => onNavigate('/talent')}
          refreshKey={refreshKey}
          onRefreshComplete={completeRefreshTask}
        />
      </motion.div>

      <motion.div {...reveal(0.1)} className="yuku-home-section"><ProfessionalServicesSection refreshKey={refreshKey} onViewAll={() => onNavigate('/jasa-profesional')} /></motion.div>

      <motion.div {...reveal(0.12)} ref={promoSectionRef} className="yuku-home-section">
        <PromoCarousel
          promotions={promotions}
          isLoading={isLoadingPromotions}
          onNavigate={onNavigate}
        />
      </motion.div>

      <motion.nav aria-label="Informasi lainnya" className="mx-3 mb-5 mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl border border-[#E8DDF8] bg-white px-3 py-3 text-[10px] font-semibold text-[#765C91]">
        <button type="button" onClick={() => onNavigate('/merchant-partner')} className="transition hover:text-[#6819C8]">Mitra</button>
        <button type="button" onClick={() => onNavigate('/cara-kerja')} className="transition hover:text-[#6819C8]">Cara Kerja</button>
        <button type="button" onClick={() => onNavigate('/faq')} className="transition hover:text-[#6819C8]">Bantuan</button>
        <button type="button" onClick={() => onNavigate('/daftar-talent')} className="transition hover:text-[#6819C8]">Jadi Talent</button>
      </motion.nav>
    </div>
  );
};

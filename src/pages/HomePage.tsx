import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Search, RefreshCw, Menu as MenuIcon } from 'lucide-react';
import { HeroSection } from '../components/home/HeroSection';
import { ServiceModeSection } from '../components/home/ServiceModeSection';
import { PromoCarousel } from '../components/home/PromoCarousel';
import { ActivityCategories } from '../components/home/ActivityCategories';
import { ProfessionalServicesSection } from '../components/home/ProfessionalServicesSection';
import { FeaturedTalentSection } from '../components/home/FeaturedTalentSection';
import { AppRoute } from '../types/navigation';
import { ActivityCategoryId } from '../types/talent';
import { BrandLogo } from '../components/common/BrandLogo';
import { NotificationBell } from '../components/common/NotificationBell';
import { useAuth } from '../contexts/AuthContext';
import { HeroSlideRow, PromotionRow } from '../types/database';
import { fetchHeroSlidesFromSupabase, fetchPromotionsFromSupabase } from '../utils/supabaseMarketplace';
import { supabase } from '../lib/supabase';

interface HomePageProps {
  onNavigate: (path: AppRoute, params?: Record<string, string>) => void;
  isActive?: boolean;
}

const MOBILE_HERO_SLIDES_CACHE_KEY = 'yuku_hero_slides_cache_v1';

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
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
    window.setTimeout(() => setRefreshing(false), 900);
  }, [refreshing]);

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
    const loadHeroMode = async () => {
      const { data, error } = await (supabase as any).from('site_branding').select('hero_mode').eq('id', true).maybeSingle();
      if (isMounted && !error && data?.hero_mode) setHeroMode(data.hero_mode === 'slide' ? 'slide' : 'homepage');
    };
    void loadHeroMode();
    return () => { isMounted = false; };
  }, [refreshKey]);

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
        if (isMounted) setHeroSlidesLoaded(true);
      }
    };

    void loadHeroSlides();
    window.addEventListener('online', loadHeroSlides);
    return () => {
      isMounted = false;
      window.removeEventListener('online', loadHeroSlides);
    };
  }, [refreshKey]);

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
      className="yuku-app-home yuku-home-feed relative isolate flex min-h-screen flex-col gap-1 overflow-x-clip pb-36 bg-[#F4F4F6] text-[#24212A]"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div className="yuku-native-home-brand hidden items-center justify-between gap-3 px-4 pt-3 pb-1">
        <BrandLogo size="md" showTagline={false} className="[&>img]:h-[68px]" onClick={() => onNavigate('/')} />
        <div className="flex shrink-0 items-center gap-2">
          {user && <NotificationBell userId={user.id} userRole={role} onNavigate={onNavigate} />}
          <button type="button" aria-label="Buka menu YUKU" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event('yuku:open-mobile-menu'))} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E7E7EB] bg-white text-[#6819C8] shadow-sm transition-colors hover:bg-[#F7F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0]">
            <MenuIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="yuku-web-home-brand hidden items-center justify-between gap-3 px-4">
        <BrandLogo size="md" showTagline={false} className="[&>img]:h-[46px]" onClick={() => onNavigate('/')} />
        <div className="flex shrink-0 items-center gap-2">
          {user && <NotificationBell userId={user.id} userRole={role} onNavigate={onNavigate} />}
          <button type="button" aria-label="Buka menu YUKU" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new Event('yuku:open-mobile-menu'))} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E7E7EB] bg-white text-[#6819C8] shadow-sm transition-colors hover:bg-[#F7F7F8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#842FE0]">
            <MenuIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      {(pullOffset > 0 || refreshing) && (
        <div className="pointer-events-none flex items-center justify-center gap-2 overflow-hidden text-[11px] font-semibold text-[#6C1DC9] transition-[height] duration-100" style={{ height: `${refreshing ? 42 : Math.min(pullOffset * 0.65, 42)}px` }} role="status" aria-live="polite">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} style={{ transform: refreshing ? undefined : `rotate(${Math.min(pullOffset * 2, 180)}deg)` }} />
          {!refreshing && (pullOffset >= 85 ? 'Lepaskan untuk refresh' : 'Tarik untuk refresh')}
        </div>
      )}
      {isMobileViewport && heroMode === 'homepage' && <motion.section {...reveal(0)} className="px-3 pt-0 pb-1 lg:hidden">
        <div className="yuku-home-mobile-hero relative isolate rounded-[28px] bg-transparent">
          <div className="relative w-full overflow-hidden rounded-[28px] bg-[#3B1768]" style={{ aspectRatio: "1.32", background: "#3B1768" }}>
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
            {mobileHeroHasVisibleImage && <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24 bg-gradient-to-t from-[#24103F]/80 via-[#24103F]/30 to-transparent" />}
            <div className="absolute inset-x-0 bottom-3 z-20 flex flex-wrap items-center justify-center gap-2 px-2">
              <button type="button" onClick={() => onNavigate('/talent')} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/90 bg-white px-6 text-[12px] font-extrabold text-[#53169D] shadow-[0_5px_16px_rgba(28,10,48,0.22)] transition hover:bg-[#F7F0FF] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C1DC9] focus-visible:ring-offset-2">
                Mulai Jelajah <Search className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </motion.section>}

      {(!isMobileViewport || heroMode === 'slide') && (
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

      <motion.div {...reveal(0.06)} className="yuku-home-section yuku-home-mode pt-0">
        <ServiceModeSection onSelectMode={(mode) => onNavigate('/talent', { mode })} />
      </motion.div>

      <motion.div {...reveal(0.04)} className="yuku-home-section yuku-home-categories pb-2 sm:pb-4">
        <ActivityCategories onSelectCategory={handleSelectCategory} />
      </motion.div>

      <motion.div {...reveal(0.08)} className="yuku-home-section yuku-home-featured">
        <FeaturedTalentSection
          onSelectTalent={handleSelectTalent}
          onViewAllClick={() => onNavigate('/talent')}
        />
      </motion.div>

      <motion.div {...reveal(0.1)} className="yuku-home-section"><ProfessionalServicesSection onViewAll={() => onNavigate('/jasa-profesional')} /></motion.div>

      <motion.div {...reveal(0.12)} ref={promoSectionRef} className="yuku-home-section">
        <PromoCarousel
          promotions={promotions}
          isLoading={isLoadingPromotions}
          onNavigate={onNavigate}
        />
      </motion.div>

      <motion.nav aria-label="Informasi lainnya" className="mx-3 mb-5 mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl border border-[#E8DDF8] bg-white px-3 py-3 text-[10px] font-semibold text-[#765C91]">
        <button type="button" onClick={() => onNavigate('/merchant-partner')} className="transition hover:text-[#6C1DC9]">Mitra</button>
        <button type="button" onClick={() => onNavigate('/cara-kerja')} className="transition hover:text-[#6C1DC9]">Cara Kerja</button>
        <button type="button" onClick={() => onNavigate('/faq')} className="transition hover:text-[#6C1DC9]">Bantuan</button>
        <button type="button" onClick={() => onNavigate('/daftar-talent')} className="transition hover:text-[#6C1DC9]">Jadi Talent</button>
      </motion.nav>
    </div>
  );
};
